// Projet Supabase : MY-dtf (rgvstogngayhbyvijrbd)
plugins {
    id("com.android.application")
    kotlin("android")
    kotlin("plugin.serialization")
    kotlin("plugin.compose")
}

// Configuration d'une installation (atelier) : -Pmydtf.xxx=... ou variables d'environnement MYDTF_XXX,
// sinon valeurs de l'atelier d'origine. Aucune modification du code n'est nécessaire.
fun cfg(key: String, def: String): String =
    (project.findProperty("mydtf.$key") as String?) ?: System.getenv("MYDTF_" + key.uppercase()) ?: def
val cfgSupabaseUrl = cfg("supabaseUrl", "https://rgvstogngayhbyvijrbd.supabase.co")
val cfgAnonKey = cfg("anonKey", "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJndnN0b2duZ2F5aGJ5dmlqcmJkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzNzc3MjIsImV4cCI6MjExMTk1MzcyMn0.TfiRtb6p1jmDd3AEan4_sFUj0yk8z9z0qRts8hH-6VE")
val cfgAppName = cfg("appName", "debieb Graphic")
val cfgAppId = cfg("appId", "com.mydtf")
val cfgAdminUrl = cfg("adminUrl", "mydtf-admin.pages.dev")
val cfgFilesUrl = cfg("filesUrl", "https://mydtf-files.mydtf.workers.dev")

android {
    namespace = "com.mydtf.client"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.mydtf.client"
        minSdk = 26
        targetSdk = 35
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        versionCode = (System.getenv("BUILD_NUMBER") ?: "1").toInt()
        versionName = "1.2." + (System.getenv("BUILD_NUMBER") ?: "0")
        buildConfigField("String", "SUPABASE_URL", "\"$cfgSupabaseUrl\"")
        buildConfigField("String", "SUPABASE_ANON_KEY", "\"$cfgAnonKey\"")
        buildConfigField("String", "ADMIN_URL", "\"$cfgAdminUrl\"")
        buildConfigField("String", "FILES_URL", "\"$cfgFilesUrl\"")
        buildConfigField("String", "APP_NAME", "\"$cfgAppName\"")
        // Version d'essai : installée à côté de l'application des clients, sans mise à jour automatique ni notifications.
        buildConfigField("boolean", "TRIAL", cfg("trial", "false"))
    }

    signingConfigs {
        // Clé de signature stable fournie par le CI (secret), sinon clé debug.
        val ks = System.getenv("MYDTF_KEYSTORE")
        if (ks != null && file(ks).exists()) {
            create("release") {
                storeFile = file(ks)
                storePassword = System.getenv("MYDTF_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("MYDTF_KEY_ALIAS")
                keyPassword = System.getenv("MYDTF_KEY_PASSWORD")
            }
        }
    }

    // Deux applications à partir du même code : « My DTF » (clients) et « My DTF Pro » (équipe).
    flavorDimensions += "app"
    productFlavors {
        create("client") {
            dimension = "app"
            applicationId = "$cfgAppId.client"
            resValue("string", "app_name", cfgAppName)
            buildConfigField("boolean", "ADMIN", "false")
        }
        create("pro") {
            dimension = "app"
            applicationId = "$cfgAppId.pro"
            resValue("string", "app_name", "$cfgAppName Pro")
            buildConfigField("boolean", "ADMIN", "false")
        }
        create("livreur") {
            dimension = "app"
            applicationId = "$cfgAppId.livreur"
            resValue("string", "app_name", "$cfgAppName Livreur")
            buildConfigField("boolean", "ADMIN", "false")
        }
        create("discipline") {
            dimension = "app"
            applicationId = "$cfgAppId.discipline"
            resValue("string", "app_name", "debieb Discipline")
            buildConfigField("boolean", "ADMIN", "false")
        }
        create("admin") {
            dimension = "app"
            applicationId = "$cfgAppId.admin"
            resValue("string", "app_name", "$cfgAppName Admin")
            buildConfigField("boolean", "ADMIN", "true")
        }
    }
    // Code commun aux applications de l'équipe et de l'administrateur.
    sourceSets {
        getByName("main").assets.srcDir("../../my_dtf_client_web/studio-assets")
        getByName("pro").java.srcDir("src/team/java")
        getByName("admin").java.srcDir("src/team/java")
        getByName("discipline").java.srcDir("src/team/java")
        getByName("discipline").assets.srcDir("src/team/assets")
        getByName("pro").assets.srcDir("src/team/assets")
        getByName("admin").assets.srcDir("src/team/assets")
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    buildFeatures { compose = true; buildConfig = true }
    packaging { resources.excludes += "/META-INF/{AL2.0,LGPL2.1,INDEX.LIST,DEPENDENCIES}" }
}

dependencies {
    implementation(project(":core"))

    val composeBom = platform("androidx.compose:compose-bom:2024.12.01")
    implementation(composeBom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.compose.animation:animation")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.navigation:navigation-compose:2.8.5")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.work:work-runtime-ktx:2.9.1")
    implementation("com.google.firebase:firebase-messaging:24.1.2")
    implementation("androidx.core:core-splashscreen:1.0.1")

    implementation(platform("io.github.jan-tennert.supabase:bom:3.0.3"))
    implementation("io.github.jan-tennert.supabase:postgrest-kt")
    implementation("io.github.jan-tennert.supabase:auth-kt")
    implementation("io.github.jan-tennert.supabase:storage-kt")
    implementation("io.github.jan-tennert.supabase:realtime-kt")
    implementation("io.github.jan-tennert.supabase:functions-kt")
    implementation("io.ktor:ktor-client-okhttp:3.0.3")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")

    implementation("io.coil-kt:coil-compose:2.7.0")
    implementation("com.google.zxing:core:3.5.3")
    implementation("com.google.android.gms:play-services-code-scanner:16.1.0")

    // Lecture du code des commandes dans l'application des clients.
    "clientImplementation"("androidx.camera:camera-camera2:1.4.1")
    "clientImplementation"("androidx.camera:camera-lifecycle:1.4.1")
    "clientImplementation"("androidx.camera:camera-view:1.4.1")

    debugImplementation("androidx.compose.ui:ui-tooling")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
    androidTestImplementation(composeBom)
    androidTestImplementation("androidx.compose.ui:ui-test-junit4")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test:runner:1.6.2")
}
