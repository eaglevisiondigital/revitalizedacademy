// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "RVAHealthPreviewPolicy",
    targets: [
        .target(name: "HealthBridgePolicy", path: "Policy"),
        .testTarget(name: "HealthBridgePolicyTests", dependencies: ["HealthBridgePolicy"], path: "Tests")
    ]
)
