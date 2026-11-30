pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositories {
        // The release workflow builds bansifywrap from its tag and publishes it
        // to the runner's local Maven repo; JitPack stays for local builds.
        mavenLocal()
        google()
        mavenCentral()
        maven("https://jitpack.io")
    }
}

rootProject.name = "bansify-drive"
include(":app")
