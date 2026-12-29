# Third-party notices

## Textream

`packages/protocol/speech-follow.ts` contains an adapted TypeScript port of the speech-to-text alignment in Textream 1.7.1 (`SpeechTextAlignment.swift`, `PromptMatcher.swift`, `SpeechRecognizer.swift`), https://github.com/f/textream.

```text
MIT License

Copyright (c) 2026 Fatih Kadir Akin

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Vosk Russian model and sherpa-onnx (Mac app)

The Mac app contains the Vosk small streaming Russian model (`vosk-model-small-streaming-ru`, Alpha Cephei, https://huggingface.co/alphacep/vosk-model-small-streaming-ru) and runs it with sherpa-onnx (https://github.com/k2-fsa/sherpa-onnx). Both are licensed under the Apache License, Version 2.0: https://www.apache.org/licenses/LICENSE-2.0. sherpa-onnx includes ONNX Runtime (Microsoft, MIT License), OpenFst and Kaldi components (Apache License 2.0), SentencePiece-compatible code (Apache License 2.0), KISS FFT (BSD 3-Clause) and utf8proc (MIT License).

The build uses the sherpa-onnx package without speech synthesis, so it contains no espeak-ng (GPL).
