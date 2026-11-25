import java.net.URI
import java.util.Base64
import groovy.json.JsonOutput

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.kapt")
}

fun backendConfig(name: String, viteName: String): String {
    System.getenv(name)?.takeIf { it.isNotBlank() }?.let { return it }
    System.getenv(viteName)?.takeIf { it.isNotBlank() }?.let { return it }

    val envFile = rootProject.file("../.env")
    if (!envFile.isFile) return ""
    return envFile.readLines().firstNotNullOfOrNull { line ->
        val entry = line.trim().removePrefix("export ").trim()
        if (entry.isEmpty() || entry.startsWith("#")) return@firstNotNullOfOrNull null
        val parts = entry.split("=", limit = 2)
        if (parts.size != 2 || parts[0].trim() != name) return@firstNotNullOfOrNull null
        parts[1].trim().removeSurrounding("\"").removeSurrounding("'")
    } ?: ""
}

val supabaseUrl = backendConfig("SUPABASE_URL", "VITE_SUPABASE_URL")
val supabasePublishableKey = backendConfig("SUPABASE_PUBLISHABLE_KEY", "VITE_SUPABASE_PUBLISHABLE_KEY")
val parsedSupabaseUri = runCatching { URI(supabaseUrl) }.getOrNull()
val supabaseUrlIsValid = parsedSupabaseUri?.let {
    it.scheme == "https" && !it.host.isNullOrBlank() &&
        it.userInfo == null && it.rawQuery == null && it.rawFragment == null &&
        (it.path.isNullOrEmpty() || it.path == "/")
} == true

if (!supabaseUrlIsValid) {
    throw GradleException("Configure SUPABASE_URL com uma URL HTTPS válida antes de gerar o APK conectado.")
}
if (supabasePublishableKey.isBlank()) {
    throw GradleException("Configure SUPABASE_PUBLISHABLE_KEY antes de gerar o APK conectado.")
}
// Qualquer chave embutida no APK pode ser extraída: NUNCA aceite uma chave secreta.
val decodedLegacyKey = runCatching {
    val payload = supabasePublishableKey.split(".").getOrNull(1) ?: ""
    String(Base64.getUrlDecoder().decode(payload), Charsets.UTF_8)
}.getOrDefault("")
if (supabasePublishableKey.startsWith("sb_secret_", ignoreCase = true) ||
    supabasePublishableKey.contains("service_role", ignoreCase = true) ||
    decodedLegacyKey.contains("service_role", ignoreCase = true)) {
    throw GradleException("Chave privada do Supabase detectada. Configure somente SUPABASE_PUBLISHABLE_KEY pública.")
}

android {
    namespace = "br.com.lacmar.rotaemsintonia"
    compileSdk = 36

    defaultConfig {
        applicationId = "br.com.lacmar.rotaemsintonia"
        minSdk = 26
        targetSdk = 36
        versionCode = 7
        versionName = "0.7.0"
        buildConfigField("String", "SUPABASE_URL", JsonOutput.toJson(supabaseUrl))
        buildConfigField("String", "SUPABASE_PUBLISHABLE_KEY", JsonOutput.toJson(supabasePublishableKey))
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    // A release build must be signed with a private production key, never
    // with the Android debug certificate. CI supplies these values as secrets.
    signingConfigs {
        create("production") {
            val keystorePath = System.getenv("ANDROID_RELEASE_KEYSTORE_PATH")
                ?.takeIf { it.isNotBlank() } ?: "__missing_release_keystore__.jks"
            storeFile = file(keystorePath)
            storePassword = System.getenv("ANDROID_RELEASE_STORE_PASSWORD") ?: ""
            keyAlias = System.getenv("ANDROID_RELEASE_KEY_ALIAS") ?: ""
            keyPassword = System.getenv("ANDROID_RELEASE_KEY_PASSWORD") ?: ""
        }
    }

    buildTypes {
        getByName("release") {
            isDebuggable = false
            signingConfig = signingConfigs.getByName("production")
        }
    }

}

// Refuse release builds with missing signing credentials instead of silently
// producing an unsigned APK that somebody might mistake for distributable.
tasks.matching { it.name == "validateSigningRelease" }.configureEach {
    doFirst {
        val names = listOf(
            "ANDROID_RELEASE_KEYSTORE_PATH",
            "ANDROID_RELEASE_STORE_PASSWORD",
            "ANDROID_RELEASE_KEY_ALIAS",
            "ANDROID_RELEASE_KEY_PASSWORD",
        )
        val missing = names.filter { System.getenv(it).isNullOrBlank() }
        if (missing.isNotEmpty()) {
            throw GradleException("Assinatura release ausente: configure " + missing.joinToString(", "))
        }
        val keystorePath = System.getenv("ANDROID_RELEASE_KEYSTORE_PATH")!!
        if (!file(keystorePath).isFile) {
            throw GradleException("O arquivo keystore de produção não foi encontrado.")
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.fromTarget("17"))
    }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2025.12.00"))
    implementation("androidx.activity:activity-compose:1.13.0")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.room:room-runtime:2.8.5")
    implementation("androidx.room:room-ktx:2.8.5")
    kapt("androidx.room:room-compiler:2.8.5")
    implementation("androidx.work:work-runtime-ktx:2.12.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    testImplementation("junit:junit:4.13.2")
    debugImplementation("androidx.compose.ui:ui-tooling")
}

