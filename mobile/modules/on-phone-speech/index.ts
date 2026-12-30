import { NativeModule, requireNativeModule } from 'expo';

declare class OnPhoneSpeech extends NativeModule<{
  /** TinyASR's own events, as JSON. */
  heard: (heard: { events: string }) => void;
}> {
  start(): Promise<void>;
  /** 16-bit mono sound at 16 kHz. */
  push(sound: ArrayBuffer): void;
  /** Resolves to the last events. */
  finish(): Promise<string>;
}

/** English speech to text on the phone. One microphone, so one at a time. */
export const onPhoneSpeech = () => requireNativeModule<OnPhoneSpeech>('OnPhoneSpeech');
