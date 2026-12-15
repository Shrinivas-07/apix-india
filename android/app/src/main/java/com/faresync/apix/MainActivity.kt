package com.faresync.apix

import android.annotation.SuppressLint
import androidx.appcompat.app.AlertDialog
import android.app.DownloadManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Bundle
import android.os.Environment
import android.os.Message
import android.text.InputType
import android.view.View
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.URLUtil
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import androidx.webkit.WebViewAssetLoader
import java.io.IOException

class MainActivity : AppCompatActivity() {

    private lateinit var rootContainer: FrameLayout
    private lateinit var swipeRefresh: SwipeRefreshLayout
    private lateinit var webView: WebView
    private lateinit var topProgressBar: ProgressBar
    private lateinit var assetLoader: WebViewAssetLoader

    @Volatile
    private var canPullToRefresh: Boolean = true
    private var fallbackActive: Boolean = false
    private var splashReady: Boolean = false

    companion object {
        private const val PREFS_NAME = "faresync_apix_prefs"
        private const val KEY_LIVE_URL = "live_web_url"
        private const val BUNDLED_ORIGIN = "https://appassets.androidplatform.net"
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        val splashScreen = installSplashScreen()
        splashScreen.setKeepOnScreenCondition { !splashReady }

        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        configureSystemBars()

        rootContainer = findViewById(R.id.rootContainer)
        swipeRefresh = findViewById(R.id.swipeRefresh)
        webView = findViewById(R.id.webView)
        topProgressBar = findViewById(R.id.topProgressBar)

        applyEdgeToEdgeInsets()
        assetLoader = buildSpaAssetLoader()
        configureSwipeRefresh()
        configureWebView()
        configureBackNavigation()

        // Ensure splash stays max ~650ms even if live network takes longer
        rootContainer.postDelayed({ splashReady = true }, 650)

        handleIncomingIntent(intent, initialLoad = true)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingIntent(intent, initialLoad = false)
    }

    private fun configureSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val obsidian = Color.parseColor("#060911")
        @Suppress("DEPRECATION")
        window.statusBarColor = obsidian
        @Suppress("DEPRECATION")
        window.navigationBarColor = obsidian
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }
    }

    private fun applyEdgeToEdgeInsets() {
        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, windowInsets ->
            val insets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or
                    WindowInsetsCompat.Type.displayCutout() or
                    WindowInsetsCompat.Type.ime()
            )
            view.setPadding(insets.left, insets.top, insets.right, insets.bottom)
            windowInsets
        }
    }

    private fun buildSpaAssetLoader(): WebViewAssetLoader {
        val baseHandler = WebViewAssetLoader.AssetsPathHandler(this)
        val spaHandler = WebViewAssetLoader.PathHandler { path ->
            val cleanPath = path.trimStart('/')
            val assetRelPath = if (cleanPath.isEmpty()) "www/index.html" else "www/$cleanPath"

            // Serve real static file if it exists inside assets/www/
            val directResponse = baseHandler.handle(assetRelPath)
            if (directResponse != null) {
                return@PathHandler directResponse
            }

            // SPA fallback for React Router routes (/search, /airport/BOM, /dgca, etc.)
            val looksLikeFile = cleanPath.substringAfterLast('/', "").contains('.')
            if (!looksLikeFile) {
                try {
                    val stream = assets.open("www/index.html")
                    return@PathHandler WebResourceResponse("text/html", "UTF-8", stream)
                } catch (_: IOException) {
                    return@PathHandler null
                }
            }
            null
        }

        return WebViewAssetLoader.Builder()
            .setDomain("appassets.androidplatform.net")
            .addPathHandler("/", spaHandler)
            .build()
    }

    private fun configureSwipeRefresh() {
        swipeRefresh.setColorSchemeColors(
            ContextCompat.getColor(this, R.color.sky_accent),
            ContextCompat.getColor(this, R.color.emerald_accent)
        )
        swipeRefresh.setProgressBackgroundColorSchemeColor(
            ContextCompat.getColor(this, R.color.obsidian_surface)
        )
        swipeRefresh.setOnChildScrollUpCallback { _, _ ->
            !canPullToRefresh || webView.scrollY > 0
        }
        swipeRefresh.setOnRefreshListener {
            fallbackActive = false
            val targetUrl = webView.url ?: resolveInitialBaseUrl()
            if (targetUrl.startsWith(BUNDLED_ORIGIN) && hasCustomLiveUrl() && isOnline()) {
                webView.loadUrl(resolveInitialBaseUrl())
            } else {
                webView.reload()
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        webView.setBackgroundColor(Color.parseColor("#060911"))
        webView.isVerticalScrollBarEnabled = false
        webView.isHorizontalScrollBarEnabled = false

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            useWideViewPort = true
            loadWithOverviewMode = true
            javaScriptCanOpenWindowsAutomatically = true
            setSupportMultipleWindows(true)
            builtInZoomControls = false
            displayZoomControls = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            cacheMode = WebSettings.LOAD_DEFAULT
            mediaPlaybackRequiresUserGesture = false
            userAgentString = "$userAgentString FareSyncAPIxAndroid/${BuildConfig.VERSION_NAME}"
        }

        webView.addJavascriptInterface(FareSyncBridge(), "FareSyncAndroid")

        webView.setDownloadListener { url, userAgent, contentDisposition, mimetype, _ ->
            try {
                if (!url.startsWith("http://") && !url.startsWith("https://")) {
                    Toast.makeText(this, "Export ready inside web view", Toast.LENGTH_SHORT).show()
                    return@setDownloadListener
                }
                val fileName = URLUtil.guessFileName(url, contentDisposition, mimetype)
                val request = DownloadManager.Request(Uri.parse(url)).apply {
                    setMimeType(mimetype)
                    addRequestHeader("User-Agent", userAgent)
                    setTitle(fileName)
                    setDescription("Downloading FareSync APIx report...")
                    setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                    setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName)
                }
                val dm = getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
                dm.enqueue(request)
                Toast.makeText(this, "Downloading $fileName...", Toast.LENGTH_SHORT).show()
            } catch (_: Exception) {
                openExternalUri(Uri.parse(url))
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                if (newProgress in 1..99) {
                    topProgressBar.visibility = View.VISIBLE
                    topProgressBar.progress = newProgress
                } else {
                    topProgressBar.visibility = View.GONE
                    swipeRefresh.isRefreshing = false
                }
            }

            override fun onCreateWindow(
                view: WebView?,
                isDialog: Boolean,
                isUserGesture: Boolean,
                resultMsg: Message?
            ): Boolean {
                val transport = WebView(this@MainActivity).apply {
                    webViewClient = object : WebViewClient() {
                        override fun shouldOverrideUrlLoading(
                            popupView: WebView?,
                            request: WebResourceRequest?
                        ): Boolean {
                            request?.url?.let { uri ->
                                if (isInternalUri(uri)) {
                                    this@MainActivity.webView.loadUrl(uri.toString())
                                } else {
                                    openExternalUri(uri)
                                }
                            }
                            destroy()
                            return true
                        }
                    }
                }
                val obj = resultMsg?.obj
                if (obj is WebView.WebViewTransport) {
                    obj.webView = transport
                    resultMsg.sendToTarget()
                    return true
                }
                return false
            }
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val uri = request?.url ?: return null
                return if (uri.host == "appassets.androidplatform.net") {
                    assetLoader.shouldInterceptRequest(uri)
                } else {
                    null
                }
            }

            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val uri = request?.url ?: return false
                if (isInternalUri(uri)) {
                    return false
                }
                openExternalUri(uri)
                return true
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                super.onPageStarted(view, url, favicon)
                topProgressBar.visibility = View.VISIBLE
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                splashReady = true
                topProgressBar.visibility = View.GONE
                swipeRefresh.isRefreshing = false
                injectAndroidScrollGuard()
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true) {
                    swipeRefresh.isRefreshing = false
                    topProgressBar.visibility = View.GONE
                    splashReady = true
                    val failedUrl = request.url?.toString().orEmpty()
                    if (!failedUrl.startsWith(BUNDLED_ORIGIN) && !fallbackActive) {
                        fallbackActive = true
                        Toast.makeText(
                            this@MainActivity,
                            "Live mirror offline — switched to bundled terminal",
                            Toast.LENGTH_SHORT
                        ).show()
                        webView.loadUrl("$BUNDLED_ORIGIN/")
                    }
                }
            }
        }
    }

    private fun injectAndroidScrollGuard() {
        val script = """
            (function() {
              if (window.__fareSyncScrollHooked) return;
              window.__fareSyncScrollHooked = true;
              window.addEventListener('touchstart', function(ev) {
                if (!window.FareSyncAndroid) return;
                var el = ev.target;
                var atTop = (window.scrollY || document.documentElement.scrollTop || 0) <= 2;
                while (el && el !== document.body) {
                  if (el.scrollHeight > el.clientHeight + 4) {
                    var st = window.getComputedStyle(el);
                    if ((st.overflowY === 'auto' || st.overflowY === 'scroll') && el.scrollTop > 1) {
                      atTop = false;
                      break;
                    }
                  }
                  el = el.parentElement;
                }
                window.FareSyncAndroid.setCanPullRefresh(atTop);
              }, { passive: true });
            })();
        """.trimIndent()
        webView.evaluateJavascript(script, null)
    }

    private fun configureBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })
    }

    private fun handleIncomingIntent(intent: Intent?, initialLoad: Boolean) {
        val data = intent?.data
        if (data != null && data.scheme == "faresync" && data.host == "app") {
            val path = data.path ?: "/"
            if (path == "/sync-settings") {
                if (initialLoad) {
                    webView.loadUrl(resolveInitialBaseUrl())
                }
                rootContainer.postDelayed({ showSyncSettingsDialog() }, 250)
                return
            }
            val targetBase = resolveInitialBaseUrl().trimEnd('/')
            webView.loadUrl("$targetBase$path")
            return
        }

        if (initialLoad) {
            webView.loadUrl(resolveInitialBaseUrl())
        }
    }

    private fun getSavedLiveUrl(): String {
        val prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
        val saved = prefs.getString(KEY_LIVE_URL, null)?.trim().orEmpty()
        return saved.ifEmpty { BuildConfig.LIVE_WEB_URL.trim() }
    }

    private fun hasCustomLiveUrl(): Boolean {
        val url = getSavedLiveUrl()
        return url.startsWith("https://") || url.startsWith("http://")
    }

    private fun resolveInitialBaseUrl(): String {
        val liveUrl = getSavedLiveUrl().trimEnd('/')
        return if ((liveUrl.startsWith("https://") || liveUrl.startsWith("http://")) && isOnline()) {
            "$liveUrl/"
        } else {
            "$BUNDLED_ORIGIN/"
        }
    }

    private fun isInternalUri(uri: Uri): Boolean {
        val host = uri.host?.lowercase().orEmpty()
        if (host == "appassets.androidplatform.net") return true
        val liveHost = Uri.parse(getSavedLiveUrl()).host?.lowercase().orEmpty()
        if (liveHost.isNotEmpty() && host == liveHost) return true
        return false
    }

    private fun isOnline(): Boolean {
        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val network = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(network) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    private fun openExternalUri(uri: Uri) {
        try {
            val viewIntent = Intent(Intent.ACTION_VIEW, uri).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(viewIntent)
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(this, "No app installed to open link", Toast.LENGTH_SHORT).show()
        }
    }

    private fun showSyncSettingsDialog() {
        val prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
        val currentLive = prefs.getString(KEY_LIVE_URL, BuildConfig.LIVE_WEB_URL).orEmpty()

        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            val padH = (20 * resources.displayMetrics.density).toInt()
            val padV = (14 * resources.displayMetrics.density).toInt()
            setPadding(padH, padV, padH, padV)
        }

        val infoText = TextView(this).apply {
            text = "Connect your live Vercel deployment URL once to receive all future UI and feature updates automatically without reinstalling the APK.\n\nCurrent mode: " +
                if (currentLive.isNotBlank()) "Live Web ($currentLive)" else "Bundled Offline Core (Live API synced)"
            textSize = 13f
            setTextColor(ContextCompat.getColor(this@MainActivity, R.color.slate_muted))
            setPadding(0, 0, 0, (12 * resources.displayMetrics.density).toInt())
        }

        val urlInput = EditText(this).apply {
            hint = getString(R.string.sync_dialog_hint)
            setText(currentLive)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            setSingleLine(true)
            setTextColor(ContextCompat.getColor(this@MainActivity, R.color.slate_text))
            setHintTextColor(Color.parseColor("#64748B"))
        }

        container.addView(infoText)
        container.addView(urlInput)

        AlertDialog.Builder(this)
            .setTitle(R.string.sync_dialog_title)
            .setView(container)
            .setPositiveButton(R.string.sync_dialog_save) { _, _ ->
                val raw = urlInput.text.toString().trim().trimEnd('/')
                if (raw.startsWith("https://") || raw.startsWith("http://")) {
                    prefs.edit().putString(KEY_LIVE_URL, raw).apply()
                    fallbackActive = false
                    webView.loadUrl("$raw/")
                    Toast.makeText(this, "Synced to $raw", Toast.LENGTH_SHORT).show()
                } else {
                    Toast.makeText(this, "Enter a valid https:// URL", Toast.LENGTH_SHORT).show()
                }
            }
            .setNeutralButton(R.string.sync_dialog_bundled) { _, _ ->
                prefs.edit().remove(KEY_LIVE_URL).apply()
                fallbackActive = false
                webView.loadUrl("$BUNDLED_ORIGIN/")
                Toast.makeText(this, "Switched to bundled terminal", Toast.LENGTH_SHORT).show()
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    override fun onDestroy() {
        (webView.parent as? ViewGroup)?.removeView(webView)
        webView.destroy()
        super.onDestroy()
    }

    inner class FareSyncBridge {
        @JavascriptInterface
        fun openSyncSettings() {
            runOnUiThread { showSyncSettingsDialog() }
        }

        @JavascriptInterface
        fun getAppVersion(): String = BuildConfig.VERSION_NAME

        @JavascriptInterface
        fun getActiveSource(): String {
            val url = getSavedLiveUrl()
            return if (url.isNotBlank()) "live:$url" else "bundled"
        }

        @JavascriptInterface
        fun setCanPullRefresh(enabled: Boolean) {
            canPullToRefresh = enabled
        }
    }
}
