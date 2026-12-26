// debieb AI : application autonome du gérant (sa propre fenêtre, son propre micro, sans Chrome).
// Le contenu vient de https://admin.debiebgraphicpro.com/ai : une publication du site la met à jour sans réinstaller.
plugins { id("com.android.application") }

android {
    namespace = "com.mydtf.ai"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.mydtf.ai" // à garder identique dans my_dtf_admin_v2/public/.well-known/assetlinks.json
        minSdk = 26
        targetSdk = 35
        versionCode = (System.getenv("BUILD_NUMBER") ?: "1").toInt()
        versionName = "2.0." + (System.getenv("BUILD_NUMBER") ?: "0")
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
    buildTypes { release { isMinifyEnabled = false; signingConfig = signingConfigs.findByName("release") } }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
}

dependencies {
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.core:core:1.13.1")
}
