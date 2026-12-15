plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val liveWebUrl: String = (project.findProperty("FARESYNC_LIVE_URL") as String? ?: "").trim()
val backendApiUrl: String = (project.findProperty("FARESYNC_API_URL") as String? ?: "https://apix-india-api.onrender.com").trim()

android {
    namespace = "com.faresync.apix"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.faresync.apix"
        minSdk = 24
        targetSdk = 35
        versionCode = 300
        versionName = "3.0.0"

        buildConfigField("String", "LIVE_WEB_URL", "\"$liveWebUrl\"")
        buildConfigField("String", "BACKEND_API_URL", "\"$backendApiUrl\"")
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        debug {
            applicationIdSuffix = ""
            isDebuggable = true
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

android {

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.17.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.0")
    implementation("androidx.core:core-splashscreen:1.2.0")
    implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")
    implementation("androidx.webkit:webkit:1.15.0")
}
