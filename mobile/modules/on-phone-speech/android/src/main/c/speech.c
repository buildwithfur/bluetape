// The Android side of TinyASR. Built into jniLibs by build-libraries.sh.
#include <android/asset_manager_jni.h>
#include <jni.h>
#include <stdlib.h>

#include "tinyasr.h"

typedef struct {
  tinyasr_models *models;
  tinyasr_session *session;
} recognizer;

#define NATIVE(type, name) JNIEXPORT type JNICALL Java_io_indiego_bluetape_speech_Recognizer_##name

static void fail(JNIEnv *env, const char *why) {
  (*env)->ThrowNew(env, (*env)->FindClass(env, "java/lang/IllegalStateException"), why);
}

static void release(recognizer *r) {
  tinyasr_session_free(r->session);
  tinyasr_free(r->models);
  free(r);
}

/* TinyASR writes standard UTF-8, which NewStringUTF only takes up to U+FFFF; English never goes past it. */
static jstring text(JNIEnv *env, const char *json) {
  return (*env)->NewStringUTF(env, json ? json : "[]");
}

NATIVE(jlong, open)(JNIEnv *env, jobject self, jobject assets) {
  AAssetManager *manager = AAssetManager_fromJava(env, assets);
  AAsset *speech = AAssetManager_open(manager, "speech.tzf", AASSET_MODE_BUFFER);
  AAsset *voice = AAssetManager_open(manager, "voice.onnx", AASSET_MODE_BUFFER);
  char why[512] = "The speech model is not in this app";
  recognizer *r = calloc(1, sizeof *r);
  if (r && speech && voice) {
    const void *s = AAsset_getBuffer(speech), *v = AAsset_getBuffer(voice);
    if (s && v) {
      r->models = tinyasr_load(s, AAsset_getLength(speech), v, AAsset_getLength(voice), why, sizeof why);
    }
  }
  if (speech) AAsset_close(speech);
  if (voice) AAsset_close(voice);
  if (r && r->models) r->session = tinyasr_session_new(r->models, "en", NULL, 0, 1, why, sizeof why);
  if (r && r->session) return (jlong)(intptr_t)r;
  if (r) release(r);
  fail(env, why);
  return 0;
}

NATIVE(jstring, push)(JNIEnv *env, jobject self, jlong handle, jbyteArray pcm) {
  jsize count = (*env)->GetArrayLength(env, pcm) / 2;
  int16_t *samples = malloc((size_t)count * sizeof *samples + 1);
  float *sound = malloc((size_t)count * sizeof *sound + 1);
  const char *heard = NULL;
  if (samples && sound) {
    (*env)->GetByteArrayRegion(env, pcm, 0, count * 2, (jbyte *)samples);
    for (jsize i = 0; i < count; i++) sound[i] = (float)samples[i] / 32768.0f;
    heard = tinyasr_session_push(((recognizer *)(intptr_t)handle)->session, sound, (size_t)count);
  }
  free(samples);
  free(sound);
  return text(env, heard);
}

NATIVE(jstring, finish)(JNIEnv *env, jobject self, jlong handle) {
  return text(env, tinyasr_session_finish(((recognizer *)(intptr_t)handle)->session));
}

NATIVE(void, close)(JNIEnv *env, jobject self, jlong handle) { release((recognizer *)(intptr_t)handle); }
