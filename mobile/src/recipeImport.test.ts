import { describe, expect, it } from 'vitest';
import { importProblem, importProgress, shortLink, webLink } from './recipeImport';

describe('webLink', () => {
  it('finds the link in what was typed or shared', () => {
    expect(webLink(' foodblog.example/rendang ')).toBe('https://foodblog.example/rendang');
    expect(webLink('http://foodblog.example')).toBe('http://foodblog.example');
    expect(webLink('Look at this! https://vm.tiktok.com/ZS1/ #food')).toBe(
      'https://vm.tiktok.com/ZS1/',
    );
  });

  it('refuses words', () => {
    expect(webLink('beef rendang')).toBeNull();
    expect(webLink('rendang')).toBeNull();
    expect(webLink('')).toBeNull();
  });
});

it('shortens a link to its site and path', () => {
  expect(shortLink('https://www.tiktok.com/@nenek/video/73/?lang=en')).toBe(
    'tiktok.com/@nenek/video/73',
  );
});

it('counts four steps for a video and two for a page', () => {
  expect(importProgress({ sourceType: 'tiktok', stage: 'transcribing' })).toEqual({
    at: 2,
    count: 4,
    step: 'listening',
  });
  expect(importProgress({ sourceType: 'website', stage: 'extracting_recipe' })).toEqual({
    at: 1,
    count: 2,
    step: 'writing',
  });
  expect(importProgress({ sourceType: 'website', stage: 'queued' }).at).toBe(0);
});

it('names YouTube when it blocks an import', () => {
  const lastErrorCode = 'source_unavailable';
  expect(importProblem({ sourceType: 'youtube', lastErrorCode })).toBe('youtube');
  expect(importProblem({ sourceType: 'tiktok', lastErrorCode })).toBe('link');
  expect(importProblem({ sourceType: 'youtube', lastErrorCode: 'recipe_not_found' })).toBe(
    'noRecipe',
  );
});
