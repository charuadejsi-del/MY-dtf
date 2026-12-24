// debieb AI : ouvre https://admin.debiebgraphicpro.com/ai en plein écran (Trusted Web Activity, aucun code).
// Tout le contenu vient du site : une publication du site met l'application à jour sans réinstaller.
plugins { id("com.android.application") }

android {
    namespace = "com.mydtf.ai"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.mydtf.ai" // à garder identique dans my_dtf_admin_v2/public/.well-known/assetlinks.json
        minSdk = 26
        targetSdk = 35
        versionCode = (System.getenv("BUILD_NUMBER") ?: "1").toInt()
        versionName = "1.0." + (System.getenv("BUILD_NUMBER") ?: "0")
    }
    signingConfigs {
        val ks = System.getenv("MYDTF_KEYSTORE")
        if (ks != null && file(ks).exists()) create("release") {
            storeFile = file(ks)
            storePassword = System.getenv("MYDTF_KEYSTORE_PASSWORD")
            keyAlias = "mydtf"
            keyPassword = System.getenv("MYDTF_KEYSTORE_PASSWORD")
        }
    }
    buildTypes { release { isMinifyEnabled = true; isShrinkResources = true; proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt")); signingConfig = signingConfigs.findByName("release") } }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
}

dependencies { implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.8.0") }
