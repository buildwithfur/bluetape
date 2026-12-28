import json
import subprocess
from pathlib import Path
from types import SimpleNamespace

import pytest

from bluetape_recipe_worker.client import ClaimedJob
from bluetape_recipe_worker import extract
from bluetape_recipe_worker.extract import (
    ExtractionError,
    RecipeAssessment,
    SourceAccess,
    extract_recipe_schema,
    source_page_image,
)
from bluetape_recipe_worker.security import UnsafeSourceUrl, validate_public_url


def test_extracts_recipe_json_ld() -> None:
    payload = {
        "@context": "https://schema.org",
        "@type": "Recipe",
        "name": "Rice",
        "recipeIngredient": ["1 cup rice", "2 cups water"],
        "recipeInstructions": [{"@type": "HowToStep", "text": "Cook the rice."}],
    }
    html = f'<script type="application/ld+json">{json.dumps(payload)}</script>'
    recipe = extract_recipe_schema(html)
    assert recipe is not None
    assert recipe.title == "Rice"
    assert recipe.steps == ["Cook the rice."]


def test_preserves_named_json_ld_instruction_sections() -> None:
    payload = {
        "@context": "https://schema.org",
        "@type": "Recipe",
        "name": "Nasi Lemak",
        "recipeIngredient": ["2 cups rice", "1 cup coconut milk", "Dried chilies"],
        "recipeInstructions": [
            {
                "@type": "HowToSection",
                "name": "Coconut Rice",
                "itemListElement": [{"@type": "HowToStep", "text": "Cook the rice."}],
            },
            {
                "@type": "HowToSection",
                "name": "Sambal",
                "itemListElement": [{"@type": "HowToStep", "text": "Fry the sambal."}],
            },
        ],
    }
    html = f'<script type="application/ld+json">{json.dumps(payload)}</script>'

    recipe = extract_recipe_schema(html)

    assert recipe is not None
    assert [section.name for section in recipe.sections] == ["Coconut Rice", "Sambal"]
    assert recipe.sections[0].steps == ["Cook the rice."]
    assert recipe.sections[1].steps == ["Fry the sambal."]


def test_extracts_absolute_source_page_image() -> None:
    html = '<meta property="og:image" content="/images/curry.jpg">'

    assert source_page_image(html, "https://example.com/recipes/curry") == (
        "https://example.com/images/curry.jpg"
    )


def test_persists_source_image_in_convex_storage(monkeypatch: pytest.MonkeyPatch) -> None:
    client = FakeClient()
    response = SimpleNamespace(
        headers={"content-type": "image/jpeg; charset=binary"},
        content=b"jpeg-bytes",
    )
    monkeypatch.setattr(extract.SourceAccess, "fetch", lambda *_args, **_kwargs: response)

    storage_id = extract.persist_source_image(
        social_settings(),
        client,
        social_job(),
        "https://example.com/thumbnail.jpg",
    )

    assert storage_id == "storage-image-123"
    assert client.uploaded_image == (b"jpeg-bytes", "image/jpeg")


def test_rejects_non_http_source_page_image() -> None:
    html = '<meta property="og:image" content="data:image/png;base64,abc">'

    assert source_page_image(html, "https://example.com/recipe") is None


@pytest.mark.parametrize("url", ["http://127.0.0.1/a", "http://localhost/a", "file:///tmp/a"])
def test_rejects_non_public_sources(url: str) -> None:
    with pytest.raises(UnsafeSourceUrl):
        validate_public_url(url)


class FakeClient:
    def __init__(self) -> None:
        self.stages: list[str] = []
        self.uploaded_image: tuple[bytes, str] | None = None

    def stage(self, _job: ClaimedJob, stage: str) -> None:
        self.stages.append(stage)

    def upload_source_image(self, content: bytes, content_type: str) -> str:
        self.uploaded_image = (content, content_type)
        return "storage-image-123"


def social_job() -> ClaimedJob:
    return ClaimedJob(
        job_id="job-123",
        recipe_id="recipe-123",
        source_url="https://www.youtube.com/watch?v=abc",
        source_type="youtube",
        target_locale="en",
        lease_token="lease",
    )


def social_settings() -> SimpleNamespace:
    return SimpleNamespace(
        dataimpulse_proxy_url=None,
        max_video_seconds=1800,
        max_download_bytes=10_000_000,
        max_source_image_bytes=2_000_000,
        max_visual_frames=8,
    )


def completed_process(stdout: str = "") -> subprocess.CompletedProcess[str]:
    return subprocess.CompletedProcess(["yt-dlp"], 0, stdout=stdout, stderr="")


def test_caption_recipe_skips_subtitles_and_media(monkeypatch: pytest.MonkeyPatch, tmp_path) -> None:
    commands: list[list[str]] = []
    metadata = {
        "title": "Soup",
        "description": "1 cup water. Boil the water. More: https://example.com/soup",
    }

    def fake_run(command, **_kwargs):
        commands.append(command)
        return completed_process(json.dumps(metadata))

    monkeypatch.setattr(extract, "_run", fake_run)
    monkeypatch.setattr(
        extract,
        "_parse_llm",
        lambda *_args, **_kwargs: RecipeAssessment(
            title="Soup",
            ingredients=["1 cup water"],
            steps=["Boil the water."],
            sufficient=True,
            sourceLanguage="en",
        ),
    )
    monkeypatch.setattr(
        extract,
        "extract_website",
        lambda *_args, **_kwargs: pytest.fail("a sufficient caption should not follow links"),
    )

    result = extract.extract_social(social_settings(), FakeClient(), social_job(), tmp_path)

    assert result.title == "Soup"
    assert len(commands) == 1
    assert "--skip-download" in commands[0]
    assert "--ignore-errors" in commands[0]


def test_linked_recipe_urls_are_bounded_deduplicated_and_non_social() -> None:
    caption = (
        "Recipe: https://example.com/soup?from=video#ingredients. "
        "Again https://example.com/soup?from=video#method "
        "Channel https://youtube.com/watch?v=other "
        "More at www.second.example/recipe, https://third.example/recipe "
        "and https://fourth.example/recipe"
    )

    assert extract._linked_recipe_urls(
        caption,
        "https://www.youtube.com/watch?v=abc",
    ) == [
        "https://example.com/soup?from=video",
        "https://www.second.example/recipe",
        "https://third.example/recipe",
    ]


def test_insufficient_social_caption_uses_linked_recipe_before_media(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path,
) -> None:
    metadata = {
        "title": "Soup video",
        "description": "Full recipe: https://recipes.example/soup",
        "uploader": "Kitchen Person",
        "thumbnail": "https://youtube.example/thumb.jpg",
    }
    linked_calls: list[tuple[str | None, SourceAccess | None]] = []

    monkeypatch.setattr(
        extract,
        "_run",
        lambda *_args, **_kwargs: completed_process(json.dumps(metadata)),
    )
    monkeypatch.setattr(
        extract,
        "_parse_llm",
        lambda *_args, **_kwargs: RecipeAssessment(
            title="Soup video",
            sufficient=False,
            missingEvidence=["ingredients", "steps"],
        ),
    )

    def fake_extract_website(
        _settings,
        _client,
        _job,
        *,
        source_url=None,
        access=None,
        require_sufficient=False,
    ):
        assert require_sufficient is True
        linked_calls.append((source_url, access))
        return extract.RecipeResult(
            title="Tomato Soup",
            ingredients=["4 tomatoes"],
            steps=["Simmer the tomatoes."],
            sourceName="Recipe Site",
            sourceImageUrl="https://recipes.example/soup.jpg",
            sourceLanguage="en",
        )

    monkeypatch.setattr(extract, "extract_website", fake_extract_website)
    monkeypatch.setattr(
        extract,
        "_download_audio",
        lambda *_args: pytest.fail("audio should not download after linked-page extraction"),
    )

    result = extract.extract_social(social_settings(), FakeClient(), social_job(), tmp_path)

    assert result.title == "Tomato Soup"
    assert result.ingredients == ["4 tomatoes"]
    assert result.sourceName == "Kitchen Person"
    assert result.sourceImageUrl == "https://recipes.example/soup.jpg"
    assert linked_calls[0][0] == "https://recipes.example/soup"
    assert isinstance(linked_calls[0][1], SourceAccess)


def test_unusable_linked_page_falls_back_to_social_subtitles(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path,
) -> None:
    assessments = iter([
        RecipeAssessment(title="Soup", sufficient=False, missingEvidence=["ingredients"]),
        RecipeAssessment(
            title="Soup",
            ingredients=["1 cup water"],
            steps=["Boil the water."],
            sufficient=True,
            sourceLanguage="en",
        ),
    ])
    monkeypatch.setattr(
        extract,
        "_run",
        lambda *_args, **_kwargs: completed_process(json.dumps({
            "title": "Soup",
            "description": "Recipe at https://example.com/not-a-recipe",
        })),
    )
    monkeypatch.setattr(
        extract,
        "extract_website",
        lambda *_args, **_kwargs: (_ for _ in ()).throw(
            ExtractionError("recipe_not_found", "No recipe on linked page")
        ),
    )
    monkeypatch.setattr(extract, "_subtitle_text", lambda *_args: "1 cup water. Boil it.")
    monkeypatch.setattr(extract, "_parse_llm", lambda *_args, **_kwargs: next(assessments))
    monkeypatch.setattr(
        extract,
        "_download_audio",
        lambda *_args: pytest.fail("subtitle recipe should still skip audio"),
    )

    result = extract.extract_social(social_settings(), FakeClient(), social_job(), tmp_path)

    assert result.steps == ["Boil the water."]


def test_incomplete_linked_page_does_not_short_circuit_social_ladder(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path,
) -> None:
    """A caption link to a blog root must not beat the video's own evidence."""
    assessments = iter([
        RecipeAssessment(title="Soup", sufficient=False, missingEvidence=["ingredients"]),
        # The linked page yields a different, partial recipe.
        RecipeAssessment(
            title="Banana Bread",
            ingredients=["3 bananas"],
            steps=["Bake it."],
            sufficient=False,
            missingEvidence=["quantities"],
            sourceLanguage="en",
        ),
        RecipeAssessment(
            title="Soup",
            ingredients=["1 cup water"],
            steps=["Boil the water."],
            sufficient=True,
            sourceLanguage="en",
        ),
    ])
    monkeypatch.setattr(
        extract,
        "_run",
        lambda *_args, **_kwargs: completed_process(json.dumps({
            "title": "Soup",
            "description": "Everything is on my site: https://example.com",
        })),
    )
    monkeypatch.setattr(
        extract.SourceAccess,
        "fetch",
        lambda *_args, **_kwargs: SimpleNamespace(text=f"<p>{'Banana bread notes. ' * 20}</p>"),
    )
    monkeypatch.setattr(extract, "_subtitle_text", lambda *_args: "1 cup water. Boil it.")
    monkeypatch.setattr(extract, "_parse_llm", lambda *_args, **_kwargs: next(assessments))

    result = extract.extract_social(social_settings(), FakeClient(), social_job(), tmp_path)

    assert result.title == "Soup"
    assert result.steps == ["Boil the water."]


def test_blocked_linked_page_leaves_social_access_unproxied(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Only the social source's own failures may activate the job's proxy."""
    access = SourceAccess("http://user-sessid.job-123:pass@proxy.example:823")
    monkeypatch.setattr(
        extract,
        "_safe_fetch",
        lambda *_args, **_kwargs: (_ for _ in ()).throw(
            ExtractionError("site_blocked", "Source returned 403")
        ),
    )

    linked = extract._extract_linked_recipe(
        social_settings(),
        FakeClient(),
        social_job(),
        access,
        "Recipe at https://example.com/soup",
        source_name="Kitchen Person",
        image=None,
    )

    assert linked is None
    assert access.using_proxy is False


def test_instagram_carousel_uses_requested_item_thumbnail(
    monkeypatch: pytest.MonkeyPatch, tmp_path
) -> None:
    metadata = {
        "title": "Three Cup Chicken",
        "description": "200g chicken. Marinate and stir-fry until cooked.",
        "entries": [
            None,
            {"thumbnail": "https://example.com/second.jpg", "duration": 8},
            {"thumbnail": "https://example.com/third.jpg", "duration": 9},
            {"thumbnail": "https://example.com/fourth.jpg", "duration": 10},
        ],
    }
    job = social_job()
    job = ClaimedJob(
        job_id=job.job_id,
        recipe_id=job.recipe_id,
        source_url="https://www.instagram.com/p/example/?img_index=4",
        source_type="instagram",
        target_locale=job.target_locale,
        lease_token=job.lease_token,
    )

    monkeypatch.setattr(
        extract, "_run", lambda *_args, **_kwargs: completed_process(json.dumps(metadata))
    )
    monkeypatch.setattr(
        extract,
        "_parse_llm",
        lambda *_args, **_kwargs: RecipeAssessment(
            title="Three Cup Chicken",
            ingredients=["200g chicken"],
            steps=["Marinate and stir-fry until cooked."],
            sufficient=True,
            sourceLanguage="en",
        ),
    )

    result = extract.extract_social(social_settings(), FakeClient(), job, tmp_path)

    assert result.sourceImageUrl == "https://example.com/fourth.jpg"


def test_instagram_carousel_uses_gallery_images_only_after_caption_is_insufficient(
    monkeypatch: pytest.MonkeyPatch, tmp_path
) -> None:
    metadata = {
        "title": "Three Cup Chicken",
        "description": "A chicken recipe.",
        "entries": [{"thumbnail": "https://example.com/first.jpg"}],
    }
    job = ClaimedJob(
        job_id="job-123",
        recipe_id="recipe-123",
        source_url="https://www.instagram.com/p/example",
        source_type="instagram",
        target_locale="en",
        lease_token="lease",
    )
    image = tmp_path / "gallery.jpg"
    image.write_bytes(b"image")
    assessments = iter([
        RecipeAssessment(
            title="Three Cup Chicken",
            sufficient=False,
            missingEvidence=["ingredients", "steps"],
            needsVisualReview=True,
        ),
        RecipeAssessment(
            title="Three Cup Chicken",
            ingredients=["200g chicken"],
            steps=["Stir-fry until cooked."],
            sufficient=True,
            sourceLanguage="en",
        ),
    ])

    monkeypatch.setattr(
        extract, "_run", lambda *_args, **_kwargs: completed_process(json.dumps(metadata))
    )
    monkeypatch.setattr(extract, "_download_gallery_images", lambda *_args: [image])
    monkeypatch.setattr(extract, "_parse_llm", lambda *_args, **_kwargs: next(assessments))
    monkeypatch.setattr(
        extract,
        "_download_audio",
        lambda *_args: pytest.fail("audio should not download after successful carousel review"),
    )

    result = extract.extract_social(social_settings(), FakeClient(), job, tmp_path)

    assert result.ingredients == ["200g chicken"]


def test_gallery_login_redirect_maps_to_login_required(
    monkeypatch: pytest.MonkeyPatch, tmp_path
) -> None:
    monkeypatch.setattr(
        extract,
        "_run",
        lambda *_args, **_kwargs: (_ for _ in ()).throw(
            ExtractionError("source_unavailable", "HTTP redirect to login page")
        ),
    )

    with pytest.raises(ExtractionError) as error:
        SourceAccess(None).run_gallerydl(["https://example.com/post"], cwd=tmp_path)

    assert error.value.code == "login_required"


def test_subtitle_recipe_skips_audio_download(monkeypatch: pytest.MonkeyPatch, tmp_path) -> None:
    commands: list[list[str]] = []
    assessments = iter([
        RecipeAssessment(title="Soup", sufficient=False, missingEvidence=["ingredients"]),
        RecipeAssessment(
            title="Soup",
            ingredients=["1 cup water"],
            steps=["Boil the water."],
            sufficient=True,
            sourceLanguage="en",
        ),
    ])

    def fake_run(command, **_kwargs):
        commands.append(command)
        return completed_process(json.dumps({"title": "Soup", "description": "Soup"}))

    monkeypatch.setattr(extract, "_run", fake_run)
    monkeypatch.setattr(extract, "_subtitle_text", lambda *_args: "1 cup water. Boil it.")
    monkeypatch.setattr(extract, "_parse_llm", lambda *_args, **_kwargs: next(assessments))

    result = extract.extract_social(social_settings(), FakeClient(), social_job(), tmp_path)

    assert result.ingredients == ["1 cup water"]
    assert len(commands) == 1


def test_subtitle_choice_prefers_provider_default_before_english() -> None:
    metadata = {
        "subtitles": {
            "ms": [{"ext": "vtt"}],
            "en": [{"ext": "vtt"}],
            "fr": [{"ext": "vtt"}],
        }
    }

    assert extract._subtitle_choice(metadata) == ("ms", False)


def test_assessment_result_preserves_detected_source_language() -> None:
    assessment = RecipeAssessment(
        title="Padang chicken curry",
        ingredients=["1 chicken"],
        steps=["Cook the chicken."],
        sufficient=True,
        sourceLanguage="ms",
    )

    result = extract._assessment_result(assessment, source_name=None, image=None)

    assert result is not None
    assert result.sourceLanguage == "ms"


def test_translation_preserves_structure_and_source_language(monkeypatch: pytest.MonkeyPatch) -> None:
    assessment = RecipeAssessment(
        title="Gulai Ayam Padang",
        ingredients=["satu ekor ayam", "garam"],
        steps=["Masak ayam.", "Masukkan garam."],
        sufficient=True,
        sourceLanguage="ms",
    )
    response = SimpleNamespace(
        raise_for_status=lambda: None,
        json=lambda: {
            "choices": [{
                "message": {
                    "content": json.dumps({
                        "title": "Padang chicken curry",
                        "ingredient:0": "one whole chicken",
                        "ingredient:1": "salt",
                        "step:0": "Cook the chicken.",
                        "step:1": "Add salt.",
                    }),
                },
            }],
        },
    )
    request: dict = {}

    def fake_post(*_args, **kwargs):
        request.update(kwargs)
        return response

    monkeypatch.setattr(extract.httpx, "post", fake_post)

    result = extract._localized_result(
        SimpleNamespace(openrouter_api_key="key", openrouter_model="deepseek/deepseek-v4.1-flash-1214"),
        assessment,
        target_locale="en",
        source_name=None,
        image=None,
    )

    assert result is not None
    assert result.title == "Padang chicken curry"
    assert result.ingredients == ["one whole chicken", "salt"]
    assert result.sourceLanguage == "ms"
    assert result.original is not None
    assert result.original.model_dump() == {
        "locale": "ms",
        "title": "Gulai Ayam Padang",
        "ingredients": ["satu ekor ayam", "garam"],
        "steps": ["Masak ayam.", "Masukkan garam."],
    }
    assert request["json"]["reasoning"] == {"effort": "none"}
    assert request["json"]["max_tokens"] == 3000
    assert request["json"]["provider"] == {
        "only": ["deepinfra/fp8"],
        "allow_fallbacks": False,
        "data_collection": "deny",
    }


def test_a_model_without_a_known_host_is_never_called(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(extract.httpx, "post", lambda *_args, **_kwargs: pytest.fail("called"))
    settings = SimpleNamespace(openrouter_api_key="key", openrouter_model="someone/new-model")

    with pytest.raises(ExtractionError, match="No known host") as error:
        extract._parse_llm(settings, source="1 cup water. Boil it.")
    assert error.value.code == "model_host_unknown"


def test_pictures_go_to_gemini_with_a_little_reasoning(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    picture = tmp_path / "frame.jpg"
    picture.write_bytes(b"picture")
    sent: dict = {}

    def fake_post(*_args, **kwargs):
        sent.update(kwargs["json"])
        content = json.dumps({"title": "Soup", "ingredients": [], "steps": [], "sufficient": False})
        return SimpleNamespace(
            raise_for_status=lambda: None,
            json=lambda: {"choices": [{"message": {"content": content}}]},
        )

    monkeypatch.setattr(extract.httpx, "post", fake_post)
    settings = SimpleNamespace(
        openrouter_api_key="key",
        openrouter_model="deepseek/deepseek-v4.1-flash-1214",
        openrouter_vision_model="google/gemini-3.6-flash",
    )

    extract._parse_llm(settings, source="Dinner!", images=[picture])
    assert sent["reasoning"] == {"effort": "minimal"}
    extract._parse_llm(settings, source="Dinner!")
    assert sent["reasoning"] == {"effort": "none"}


def test_audio_goes_only_to_its_own_host(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    audio = tmp_path / "audio.mp3"
    audio.write_bytes(b"sound")
    sent: dict = {}

    def fake_post(*_args, **kwargs):
        sent.update(kwargs["data"])
        return SimpleNamespace(raise_for_status=lambda: None, json=lambda: {"text": "Boil it."})

    monkeypatch.setattr(extract.httpx, "post", fake_post)
    settings = SimpleNamespace(
        transcription_api_key="key",
        transcription_api_url="https://openrouter.ai/api/v1/audio/transcriptions",
        transcription_model="openai/whisper-large-v3-turbo",
    )

    assert extract._transcribe_api(settings, audio) == "Boil it."
    assert json.loads(sent["provider"]) == {
        "only": ["deepinfra/us"],
        "allow_fallbacks": False,
        "data_collection": "deny",
    }


def test_translation_rejects_changed_structure(monkeypatch: pytest.MonkeyPatch) -> None:
    assessment = RecipeAssessment(
        title="Sup",
        ingredients=["air", "garam"],
        steps=["Masak."],
        sufficient=True,
        sourceLanguage="ms",
    )
    response = SimpleNamespace(
        raise_for_status=lambda: None,
        json=lambda: {
            "choices": [{
                "message": {
                    "content": json.dumps({
                        "ingredient:0": "water",
                        "step:0": "Cook.",
                    }),
                },
            }],
        },
    )
    monkeypatch.setattr(extract.httpx, "post", lambda *_args, **_kwargs: response)

    with pytest.raises(ExtractionError, match="changed the recipe structure"):
        extract._translate_assessment(
            SimpleNamespace(openrouter_api_key="key", openrouter_model="deepseek/deepseek-v4.1-flash-1214"),
            assessment,
            "en",
        )


@pytest.mark.parametrize(("locale", "language"), [("id", "Indonesian"), ("my", "Burmese")])
def test_translation_names_the_language(
    monkeypatch: pytest.MonkeyPatch, locale: str, language: str
) -> None:
    sent: dict = {}

    def fake_post(*_args, **kwargs):
        sent.update(kwargs["json"])
        return SimpleNamespace(
            raise_for_status=lambda: None,
            json=lambda: {"choices": [{"message": {"content": sent["messages"][1]["content"]}}]},
        )

    monkeypatch.setattr(extract.httpx, "post", fake_post)
    extract._translate_assessment(
        SimpleNamespace(openrouter_api_key="key", openrouter_model="deepseek/deepseek-v4.1-flash-1214"),
        RecipeAssessment(
            title="Soup", ingredients=["water"], steps=["Boil."], sufficient=True, sourceLanguage="en"
        ),
        locale,
    )

    assert f"into {language} ({locale})" in sent["messages"][0]["content"]


def test_schema_takes_the_first_of_several_authors() -> None:
    payload = {
        "@type": "Recipe",
        "name": "Soup",
        "recipeIngredient": ["water"],
        "recipeInstructions": ["Boil."],
        "author": [{"@type": "Person", "name": "Ana"}, {"@type": "Person", "name": "Ben"}],
    }
    html = f'<script type="application/ld+json">{json.dumps(payload)}</script>'

    assert extract_recipe_schema(html).sourceName == "Ana"


def test_subtitle_choice_prefers_declared_language() -> None:
    metadata = {
        "language": "ms",
        "subtitles": {
            "en": [{"ext": "vtt"}],
            "ms": [{"ext": "vtt"}],
        },
    }

    assert extract._subtitle_choice(metadata) == ("ms", False)


def test_subtitle_choice_uses_automatic_captions_only_without_manual_subtitles() -> None:
    metadata = {
        "automatic_captions": {
            "en-orig": [{"ext": "vtt", "name": "English (Original)"}],
            "ms-en": [{"ext": "vtt", "name": "Malay from English"}],
        }
    }

    assert extract._subtitle_choice(metadata) == ("en-orig", True)


def test_subtitle_download_uses_ytdlp(monkeypatch: pytest.MonkeyPatch, tmp_path) -> None:
    commands: list[list[str]] = []

    class FakeAccess:
        def run_ytdlp(self, args, *, cwd, timeout=180):
            commands.append(args)
            (cwd / "subtitle-video.ar.vtt").write_text(
                "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nموزة واحدة",
                encoding="utf-8",
            )
            return completed_process()

    text = extract._subtitle_text(
        {"subtitles": {"ar": [{"ext": "vtt"}], "en": [{"ext": "vtt"}]}},
        FakeAccess(),
        "https://www.youtube.com/watch?v=abc",
        tmp_path,
    )

    assert text == "موزة واحدة"
    assert "--write-subs" in commands[0]
    assert commands[0][commands[0].index("--sub-langs") + 1] == "ar"


def test_blocked_subtitle_falls_back_to_audio(monkeypatch: pytest.MonkeyPatch, tmp_path) -> None:
    assessments = iter([
        RecipeAssessment(title="Soup", sufficient=False, missingEvidence=["steps"]),
        RecipeAssessment(
            title="Soup",
            ingredients=["1 cup water"],
            steps=["Boil the water."],
            sufficient=True,
            sourceLanguage="en",
        ),
    ])
    audio = tmp_path / "audio.mp3"
    audio.write_bytes(b"audio")

    monkeypatch.setattr(
        extract,
        "_run",
        lambda *_args, **_kwargs: completed_process(
            json.dumps({"title": "Soup", "description": "Soup"})
        ),
    )
    monkeypatch.setattr(
        extract,
        "_subtitle_text",
        lambda *_args: (_ for _ in ()).throw(ExtractionError("site_blocked", "blocked")),
    )
    monkeypatch.setattr(extract, "_download_audio", lambda *_args: audio)
    monkeypatch.setattr(extract, "_transcribe", lambda *_args: "1 cup water. Boil it.")
    monkeypatch.setattr(extract, "_parse_llm", lambda *_args, **_kwargs: next(assessments))
    client = FakeClient()

    result = extract.extract_social(social_settings(), client, social_job(), tmp_path)

    assert result.steps == ["Boil the water."]
    assert "transcribing" in client.stages


def test_proxy_stays_active_after_direct_failure(monkeypatch: pytest.MonkeyPatch, tmp_path) -> None:
    commands: list[list[str]] = []

    def fake_run(command, **_kwargs):
        commands.append(command)
        if len(commands) == 1:
            raise ExtractionError("source_unavailable", "ERROR: HTTP Error 429: Too Many Requests")
        return completed_process("{}")

    monkeypatch.setattr(extract, "_run", fake_run)
    access = SourceAccess("http://user__sessid.job:secret@gw.dataimpulse.com:823")

    access.run_ytdlp(["--dump-single-json", "https://example.com/video"], cwd=tmp_path)
    access.run_ytdlp(["--list-subs", "https://example.com/video"], cwd=tmp_path)

    assert "--proxy" not in commands[0]
    assert commands[1][1:3] == ["--proxy", access.proxy_url]
    assert commands[2][1:3] == ["--proxy", access.proxy_url]


def test_non_blocking_ytdlp_failure_does_not_enable_proxy(
    monkeypatch: pytest.MonkeyPatch, tmp_path
) -> None:
    commands: list[list[str]] = []

    def fake_run(command, **_kwargs):
        commands.append(command)
        raise ExtractionError("source_unavailable", "ERROR: unsupported URL")

    monkeypatch.setattr(extract, "_run", fake_run)
    access = SourceAccess("http://user__sessid.job:secret@gw.dataimpulse.com:823")

    with pytest.raises(ExtractionError, match="unsupported URL"):
        access.run_ytdlp(["--dump-single-json", "https://example.com/video"], cwd=tmp_path)

    assert len(commands) == 1
    assert "--proxy" not in commands[0]
    assert access.using_proxy is False


def test_website_network_failure_retries_once_through_proxy(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[str | None] = []
    response = SimpleNamespace(status_code=200, text="recipe page")

    def fake_fetch(_url, **kwargs):
        calls.append(kwargs["proxy"])
        if len(calls) == 1:
            raise ExtractionError("source_unavailable", "ConnectTimeout: timed out")
        return response

    monkeypatch.setattr(extract, "_safe_fetch", fake_fetch)
    access = SourceAccess("http://user__sessid.job:secret@gw.dataimpulse.com:823")

    assert access.fetch("https://example.com/recipe") is response
    assert calls == [None, access.proxy_url]
    assert access.using_proxy is True


def test_safe_fetch_requests_identity_encoding(monkeypatch: pytest.MonkeyPatch) -> None:
    client_options: dict = {}

    class FakeResponse:
        status_code = 200
        headers: dict[str, str] = {}
        request = object()

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def raise_for_status(self):
            return None

        def iter_bytes(self):
            yield b"recipe"

    class FakeClient:
        def __init__(self, **kwargs):
            client_options.update(kwargs)

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def stream(self, *_args, **_kwargs):
            return FakeResponse()

    monkeypatch.setattr(extract.httpx, "Client", FakeClient)
    monkeypatch.setattr(extract, "validate_public_url", lambda _url: None)

    extract._safe_fetch("https://example.com/recipe")

    assert client_options["headers"]["Accept-Encoding"] == "identity"


@pytest.mark.parametrize(
    ("url", "expected"),
    [
        ("https://youtu.be/F2v90FWKQvA?si=abc", "https://www.youtube.com/watch?v=F2v90FWKQvA"),
        ("https://m.youtube.com/watch?v=F2v90FWKQvA&t=3", "https://www.youtube.com/watch?v=F2v90FWKQvA"),
        ("https://www.youtube.com/shorts/F2v90FWKQvA", "https://www.youtube.com/watch?v=F2v90FWKQvA"),
        ("https://www.youtube.com/@cook", None),
    ],
)
def test_youtube_watch_url(url: str, expected: str | None) -> None:
    assert extract._youtube_watch_url(url) == expected


def test_a_blocked_youtube_video_is_watched_by_gemini(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    sent: list[dict] = []

    def blocked(*_args, **_kwargs):
        raise ExtractionError("source_unavailable", "Sign in to confirm you\u2019re not a bot")

    def fake_post(*_args, **kwargs):
        sent.append(kwargs["json"])
        content = json.dumps({
            "title": "Soup",
            "ingredients": ["1 cup water"],
            "steps": ["Boil it."],
            "sufficient": True,
            "sourceLanguage": "en",
        })
        return SimpleNamespace(
            raise_for_status=lambda: None,
            json=lambda: {"choices": [{"message": {"content": content}}]},
        )

    monkeypatch.setattr(extract, "_run", blocked)
    monkeypatch.setattr(
        extract,
        "_safe_fetch",
        lambda _url: SimpleNamespace(
            json=lambda: {"title": "Secret soup", "author_name": "Cook", "thumbnail_url": "https://i.example/a.jpg"}
        ),
    )
    monkeypatch.setattr(extract.httpx, "post", fake_post)
    settings = social_settings()
    settings.openrouter_api_key = "key"
    settings.openrouter_model = "deepseek/deepseek-v4.1-flash-1214"
    settings.openrouter_vision_model = "google/gemini-3.6-flash"

    result = extract.extract_job(settings, FakeClient(), social_job(), tmp_path)

    assert (result.title, result.sourceName, result.sourceImageUrl) == (
        "Soup", "Cook", "https://i.example/a.jpg"
    )
    assert len(sent) == 1
    assert sent[0]["provider"]["only"] == ["google-ai-studio"]
    assert sent[0]["messages"][1]["content"][1] == {
        "type": "video_url",
        "video_url": {"url": "https://www.youtube.com/watch?v=abc"},
    }
    assert "Secret soup" not in json.dumps(sent[0])


def test_a_video_that_is_too_long_is_not_sent_to_gemini(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    def too_long(*_args, **_kwargs):
        raise ExtractionError("video_too_long", "Video exceeds the duration limit")

    monkeypatch.setattr(extract, "extract_social", too_long)
    monkeypatch.setattr(extract, "extract_watched_youtube", lambda *_args: pytest.fail("watched"))

    with pytest.raises(ExtractionError, match="duration"):
        extract.extract_job(social_settings(), FakeClient(), social_job(), tmp_path)


def test_each_attempt_gets_its_own_proxy_session() -> None:
    template = "http://user__sessid.{session}:secret@gw.dataimpulse.com:823"

    assert extract._new_proxy_session(template) != extract._new_proxy_session(template)
    assert extract._new_proxy_session(None) is None


def test_pictures_go_to_the_fallback_model_when_gemini_fails(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    picture = tmp_path / "frame.jpg"
    picture.write_bytes(b"picture")
    sent: list[dict] = []

    def fake_post(*_args, **kwargs):
        sent.append(kwargs["json"])
        if len(sent) == 1:
            raise extract.httpx.ConnectError("down")
        content = json.dumps({"title": "Soup"})
        return SimpleNamespace(
            raise_for_status=lambda: None,
            json=lambda: {"choices": [{"message": {"content": content}}]},
        )

    monkeypatch.setattr(extract.httpx, "post", fake_post)
    settings = SimpleNamespace(
        openrouter_api_key="key",
        openrouter_vision_model="google/gemini-3.6-flash",
    )

    assert extract._parse_llm(settings, source="Dinner!", images=[picture]).title == "Soup"
    assert sent[1]["model"] == extract.FALLBACK_MODEL
    assert sent[1]["provider"]["only"] == ["deepinfra/fp8"]
    assert sent[1]["messages"] == sent[0]["messages"]
