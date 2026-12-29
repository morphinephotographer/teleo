// swift-tools-version:5.9
import PackageDescription

// Vosk runs on sherpa-onnx; scripts/fetch-vosk.sh puts its static libraries here.
let vendor = Context.packageDirectory + "/Vendor/lib"
let libraries = [
    "sherpa-onnx-c-api", "sherpa-onnx-core", "kaldi-decoder-core", "sherpa-onnx-kaldifst-core",
    "sherpa-onnx-fstfar", "sherpa-onnx-fstngram", "sherpa-onnx-fstlookahead", "sherpa-onnx-fst",
    "kaldi-native-fbank-core", "kaldi-native-io-core", "kaldi-hmm-gmm-core", "kissfft-float",
    "ssentencepiece_core", "utf8proc", "onnxruntime", "c++",
]

let package = Package(
    name: "TeleoDesktop",
    platforms: [.macOS(.v13)],
    targets: [
        .target(name: "CSherpaOnnx", path: "Sources/CSherpaOnnx"),
        .executableTarget(
            name: "TeleoDesktop",
            dependencies: ["CSherpaOnnx"],
            path: "Sources/TeleoDesktop",
            linkerSettings: [.unsafeFlags(["-L" + vendor])]
                + libraries.map { .linkedLibrary($0) }
                + ["AVFoundation", "Speech", "CoreML", "Accelerate"].map { .linkedFramework($0) }
        ),
    ]
)
