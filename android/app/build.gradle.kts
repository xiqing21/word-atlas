plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val wordAtlasUrl: String =
    (project.findProperty("WORD_ATLAS_URL") as String?)
        ?: System.getenv("WORD_ATLAS_URL")
        ?: "https://xiqing21.github.io/word-atlas/"

val appVersionCode: Int =
    ((project.findProperty("APP_VERSION_CODE") as String?)
        ?: System.getenv("APP_VERSION_CODE"))
        ?.toIntOrNull()
        ?: 1

val appVersionName: String =
    (project.findProperty("APP_VERSION_NAME") as String?)
        ?: System.getenv("APP_VERSION_NAME")
        ?: "1.0.0"

android {
    namespace = "io.github.xiqing21.wordatlas"
    compileSdk = 35

    defaultConfig {
        applicationId = "io.github.xiqing21.wordatlas"
        minSdk = 24
        targetSdk = 35
        versionCode = appVersionCode
        versionName = appVersionName

        buildConfigField("String", "WORD_ATLAS_URL", "\"$wordAtlasUrl\"")
    }

    signingConfigs {
        val keystorePath = System.getenv("ANDROID_KEYSTORE_PATH")
        if (!keystorePath.isNullOrBlank() && file(keystorePath).exists()) {
            create("release") {
                storeFile = file(keystorePath)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD") ?: ""
                keyAlias = System.getenv("ANDROID_KEY_ALIAS") ?: ""
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD") ?: ""
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            signingConfig = signingConfigs.findByName("release")
                ?: signingConfigs.getByName("debug")
        }
        debug {
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
}
