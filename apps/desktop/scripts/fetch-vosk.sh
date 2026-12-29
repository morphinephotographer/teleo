#!/bin/bash
# Downloads the Vosk streaming model for Russian and the runtime that plays it (sherpa-onnx), both Apache-2.0.
# The runtime is the "no-tts" build on purpose: the regular one contains espeak-ng (GPL-3.0),
# which must not end up in an app sold through the App Store.
set -euo pipefail
cd "$(dirname "$0")/.."
RUNTIME=2.0.4
MODEL=sherpa-onnx-streaming-zipformer-small-ru-vosk-int8-2025-08-16
BASE=https://github.com/k2-fsa/sherpa-onnx/releases/download

get() { # url sha256 file
  if [ ! -f "$3" ] || ! echo "$2  $3" | shasum -a 256 -c - >/dev/null 2>&1; then
    curl -fsSL --retry 6 --retry-all-errors --connect-timeout 20 --speed-limit 20000 --speed-time 30 -o "$3" "$1"
  fi
  echo "$2  $3" | shasum -a 256 -c -
}
mkdir -p Vendor/download
if [ ! -f Vendor/lib/.runtime-$RUNTIME ]; then
  get "$BASE/v$RUNTIME/sherpa-onnx-v$RUNTIME-osx-universal2-static-no-tts.tar.bz2" \
    43d0a19950cd238fbc99418cd47ee3ea3470887f9cb33ca3b9c991812ba514fa Vendor/download/runtime.tar.bz2
  rm -rf Vendor/lib Vendor/unpack && mkdir -p Vendor/unpack
  tar xjf Vendor/download/runtime.tar.bz2 -C Vendor/unpack --strip-components=1 \
    "sherpa-onnx-v$RUNTIME-osx-universal2-static-no-tts/lib" "sherpa-onnx-v$RUNTIME-osx-universal2-static-no-tts/include"
  mv Vendor/unpack/lib Vendor/lib
  cp Vendor/unpack/include/sherpa-onnx/c-api/c-api.h Sources/CSherpaOnnx/include/c-api.h
  rm -rf Vendor/unpack
  touch Vendor/lib/.runtime-$RUNTIME
fi
if [ ! -f Vendor/vosk-ru/encoder.int8.onnx ]; then
  get "$BASE/asr-models/$MODEL.tar.bz2" \
    6ba68a01ff3c5445aaf2d61e9b97b026f1149dcc9049d11af3f44f55176341d8 Vendor/download/model.tar.bz2
  rm -rf Vendor/vosk-ru && mkdir -p Vendor/vosk-ru
  tar xjf Vendor/download/model.tar.bz2 -C Vendor/vosk-ru --strip-components=1
fi
if ls Vendor/lib | grep -qiE 'espeak|piper'; then echo "GPL speech synthesis found in the runtime"; exit 1; fi
