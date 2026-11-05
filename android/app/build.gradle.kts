import java.net.URI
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
    it.scheme == "https" && !it.host.isNullOrBlank()
} == true

if (!supabaseUrlIsValid) {
    throw GradleException("Configure SUPABASE_URL com uma URL HTTPS válida antes de gerar o APK conectado.")
}
if (supabasePublishableKey.isBlank()) {
    throw GradleException("Configure SUPABASE_PUBLISHABLE_KEY antes de gerar o APK conectado.")
}

android {
    namespace = "br.com.lacmar.rotaemsintonia"
    compileSdk = 36

    defaultConfig {
        applicationId = "br.com.lacmar.rotaemsintonia"
        minSdk = 26
        targetSdk = 36
        versionCode = 4
        versionName = "0.4.0"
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
    debugImplementation("androidx.compose.ui:ui-tooling")
}

