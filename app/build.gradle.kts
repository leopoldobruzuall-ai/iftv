import java.util.Properties

plugins {
    id("com.android.application")
}

// Release signing comes from keystore.properties (not committed). See README "Signing key".
val keystore = Properties().apply {
    rootProject.file("keystore.properties").takeIf { it.exists() }?.inputStream()?.use { load(it) }
}

android {
    namespace = "app.classroomhome"
    compileSdk = 36

    defaultConfig {
        applicationId = "app.classroomhome" // the app's old name; changing it would make updates a separate app
        minSdk = 26 // MimioPro 4 ships Android 11 (API 30); 26 also covers older Android 8+ panels
        targetSdk = 35
        versionCode = 10
        versionName = "2.1.0"
    }

    signingConfigs {
        if (!keystore.isEmpty) create("release") {
            storeFile = rootProject.file(keystore.getProperty("storeFile"))
            storePassword = keystore.getProperty("storePassword")
            keyAlias = keystore.getProperty("keyAlias")
            keyPassword = keystore.getProperty("keyPassword")
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.findByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    testImplementation("junit:junit:4.13.2")
}
