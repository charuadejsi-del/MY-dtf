pluginManagement {
    repositories {
        google()
        // Google-hosted Maven Central mirror for GitHub runners subject to HTTP 429.
        if (System.getenv("CI") == "true") {
            maven { url = uri("https://maven-central.storage-download.googleapis.com/maven2/") }
        }
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        // Google-hosted Maven Central mirror for GitHub runners subject to HTTP 429.
        if (System.getenv("CI") == "true") {
            maven { url = uri("https://maven-central.storage-download.googleapis.com/maven2/") }
        }
        mavenCentral()
    }
}
rootProject.name = "MyDTF"
include(":core", ":app")
