#!/usr/bin/env bash
# Builds TinyASR for iPhone and Android from its own source and puts the results
# in this folder. Only needed to move to another version of TinyASR.
#
#   ANDROID_NDK=/path/to/ndk ./build-libraries.sh
#
# Runs on Linux and macOS. Needs git and Rust (rustup).
set -euo pipefail
cd "$(dirname "$0")"

COMMIT=c2e03f26442ab2e4b9e14c3919a85eede2f86d84
RUST=1.100.1
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

git -C "$WORK" init -q source
git -C "$WORK/source" config core.sparseCheckout true
printf '/src\n/include\n/Cargo.toml\n/LICENSE\n' > "$WORK/source/.git/info/sparse-checkout"
git -C "$WORK/source" fetch -q --depth 1 --filter=blob:none https://github.com/dkaraush/tinyasr "$COMMIT"
git -C "$WORK/source" checkout -q FETCH_HEAD

rustup toolchain install "$RUST" --profile minimal
export CARGO_TARGET_DIR=$WORK/target CARGO_PROFILE_RELEASE_STRIP=debuginfo IPHONEOS_DEPLOYMENT_TARGET=16.4

library() { # target
  rustup target add --toolchain "$RUST" "$1"
  cargo "+$RUST" rustc --manifest-path "$WORK/source/Cargo.toml" \
    --release --features c-api --crate-type staticlib --target "$1"
}

# iPhone
FRAMEWORK=ios/TinyASR.xcframework
rm -rf "$FRAMEWORK"
iphone() { # slice, Rust target
  library "$2"
  mkdir -p "$FRAMEWORK/$1/Headers"
  cp "$WORK/source/include/tinyasr.h" "$FRAMEWORK/$1/Headers/"
  printf 'module CTinyASR {\n  header "tinyasr.h"\n  export *\n}\n' > "$FRAMEWORK/$1/Headers/module.modulemap"
  cp "$CARGO_TARGET_DIR/$2/release/libtinyasr.a" "$FRAMEWORK/$1/"
}
iphone ios-arm64 aarch64-apple-ios
iphone ios-arm64-simulator aarch64-apple-ios-sim
cp ios/TinyASR.plist "$FRAMEWORK/Info.plist"

# Android
CLANG=$(ls "$ANDROID_NDK"/toolchains/llvm/prebuilt/*/bin/clang)
android() { # folder, Rust target, clang target
  library "$2"
  mkdir -p "android/src/main/jniLibs/$1"
  "$CLANG" --target="$3"24 -shared -O2 -fPIC -fvisibility=hidden -Wall -Werror \
    -Wl,--gc-sections,--exclude-libs,ALL,-z,max-page-size=16384,-s \
    -I "$WORK/source/include" android/src/main/c/speech.c \
    "$CARGO_TARGET_DIR/$2/release/libtinyasr.a" -landroid -llog -lm -ldl \
    -o "android/src/main/jniLibs/$1/libbluetapespeech.so"
}
android arm64-v8a aarch64-linux-android aarch64-linux-android
RUSTFLAGS='-C target-feature=+neon' android armeabi-v7a armv7-linux-androideabi armv7a-linux-androideabi
android x86_64 x86_64-linux-android x86_64-linux-android
android x86 i686-linux-android i686-linux-android

cp "$WORK/source/LICENSE" licenses/TinyASR.txt
