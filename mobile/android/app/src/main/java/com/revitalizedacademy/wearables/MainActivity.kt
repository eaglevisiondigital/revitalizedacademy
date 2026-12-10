package com.revitalizedacademy.wearables

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.lifecycle.lifecycleScope
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant

private const val PROVIDER = "health_connect"
private const val PREVIEW_ORIGIN = "https://deploy-preview-304--revitalizedacademy.netlify.app"
private val previewHost = Uri.parse(PREVIEW_ORIGIN).host

class MainActivity : ComponentActivity() {
    private var awaitingPermission: CompletableDeferred<Unit>? = null
    private val permissionDialog = registerForActivityResult(
        PermissionController.createRequestPermissionResultContract()
    ) { awaitingPermission?.complete(Unit) }
    private val syncLock = Mutex()
    private lateinit var webView: WebView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.javaScriptCanOpenWindowsAutomatically = false
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) =
                    request.isForMainFrame && !isPreview(request.url)
            }
        }
        ViewCompat.setOnApplyWindowInsetsListener(webView) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        setContentView(webView)
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) &&
            WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
        ) {
            WebViewCompat.addWebMessageListener(webView, "rvaHealthNative", setOf(PREVIEW_ORIGIN)) { _, message, origin, mainFrame, reply ->
                if (mainFrame && isPreview(origin)) {
                    receive(runCatching { message.data }.getOrNull(), reply)
                }
            }
            assets.open("rva-wearable-bridge.js").bufferedReader().use {
                WebViewCompat.addDocumentStartJavaScript(webView, it.readText(), setOf(PREVIEW_ORIGIN))
            }
        }
        webView.loadUrl("$PREVIEW_ORIGIN/member/")
    }

    override fun onDestroy() {
        awaitingPermission?.cancel()
        if (::webView.isInitialized) webView.destroy()
        super.onDestroy()
    }

    private fun receive(raw: String?, reply: JavaScriptReplyProxy) {
        if (raw == null || raw.length > 8192) return
        val request = runCatching { JSONObject(raw) }.getOrNull() ?: return
        val id = request.optString("id")
        if (!id.matches(Regex("[0-9]{1,18}"))) return
        lifecycleScope.launch {
            val response = JSONObject().put("id", id)
            try {
                response.put("value", runMethod(request.optString("method"), request.optJSONObject("params") ?: JSONObject()))
            } catch (error: CancellationException) {
                throw error
            } catch (error: BridgeFailure) {
                response.put("error", error.message)
            } catch (_: Exception) {
                response.put("error", "Health Connect could not complete this action. Try again.")
            }
            runCatching { reply.postMessage(response.toString()) }
        }
    }

    private suspend fun runMethod(method: String, params: JSONObject): JSONObject {
        val ready = HealthConnectClient.getSdkStatus(this) == HealthConnectClient.SDK_AVAILABLE
        if (method == "getStatus" && !ready) return baseStatus(false, emptySet(), emptySet(), "unknown")
        if (!ready) throw BridgeFailure("Health Connect is unavailable. Check your Android and Health Connect updates.")
        val store = HealthConnectClient.getOrCreate(this)
        val reader = HealthStoreReader(store)
        return when (method) {
            "getStatus" -> statusAfter(store, reader.supported)
            "requestPermissions" -> {
                val requested = selections(params).intersect(reader.supported)
                if (requested.isEmpty()) throw BridgeFailure("These readings are unavailable on this device.")
                val permissions = requested.flatMap(Signal::permissions).toSet()
                val missing = permissions - store.permissionController.getGrantedPermissions()
                if (missing.isNotEmpty()) askPermissions(missing)
                statusAfter(store, reader.supported, requested)
            }
            "readSamples" -> {
                val selected = selections(params)
                val since = params.optString("since").ifBlank { null }
                val window = try { ReadWindow.recent(since, Instant.now()) }
                catch (_: IllegalArgumentException) { throw BridgeFailure("Choose an earlier, valid sync date.") }
                catch (_: java.time.DateTimeException) { throw BridgeFailure("Choose an earlier, valid sync date.") }
                val result = syncLock.withLock { reader.read(selected, window) }
                JSONObject().put("provider", PROVIDER)
                    .put("records", JSONArray(result.readings.map(Reading::toJson)))
                    .put("unavailable", keys(result.unavailable))
                    .put("truncated", result.truncated)
            }
            "openSettings" -> {
                startActivity(Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS))
                JSONObject().put("opened", true)
            }
            else -> throw BridgeFailure("Unsupported Health Connect action.")
        }
    }

    private suspend fun askPermissions(permissions: Set<String>) {
        if (awaitingPermission != null) throw BridgeFailure("Finish the open Health Connect permission screen first.")
        val result = CompletableDeferred<Unit>()
        awaitingPermission = result
        try {
            permissionDialog.launch(permissions)
            result.await()
        } finally {
            awaitingPermission = null
        }
    }

    private suspend fun statusAfter(
        store: HealthConnectClient,
        supported: Set<Signal>,
        requested: Set<Signal> = emptySet(),
    ): JSONObject {
        val permissions = store.permissionController.getGrantedPermissions()
        val granted = supported.filter { permissions.containsAll(it.permissions) }.toSet()
        val status = when {
            requested.isEmpty() -> if (granted.isEmpty()) "not_requested" else "granted"
            requested.all(granted::contains) -> "granted"
            requested.none(granted::contains) -> "denied"
            else -> "requested"
        }
        return baseStatus(true, supported, granted, status)
    }

    private fun selections(params: JSONObject): Set<Signal> {
        val list = params.optJSONArray("signals") ?: throw BridgeFailure("Choose the readings you want to share.")
        return try {
            Signal.selection((0 until list.length()).map(list::getString))
        } catch (_: IllegalArgumentException) {
            throw BridgeFailure("Choose the readings you want to share.")
        }
    }
}

private class BridgeFailure(message: String) : Exception(message)

private fun isPreview(uri: Uri) =
    uri.scheme == "https" && uri.host == previewHost && uri.port in setOf(-1, 443) && uri.userInfo == null

private fun keys(signals: Collection<Signal>) = JSONArray(signals.map(Signal::key).sorted())

private fun baseStatus(available: Boolean, supported: Set<Signal>, granted: Set<Signal>, status: String) =
    JSONObject().put("provider", PROVIDER).put("available", available)
        .put("supported", keys(supported)).put("granted", keys(granted)).put("permissionStatus", status)

private fun Reading.toJson() = JSONObject()
    .put("metric_key", signal.key)
    .put("unit", signal.unit)
    .put("external_record_id", externalId)
    .put("value_numeric", value)
    .put("observed_at", measuredAt.toString())
    .apply {
        endedAt?.let { put("observed_end_at", it.toString()) }
        cuffVendor?.let { put("metadata", JSONObject().put("source_kind", "cuff").put("cuff_vendor", it)) }
    }
