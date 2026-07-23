package com.clipedit.android

import android.os.Bundle
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.util.Log
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private val executor = Executors.newSingleThreadExecutor()
    private val TAG = "ClipEdit"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        webView = findViewById(R.id.webview)
        webView.settings.javaScriptEnabled = true
        webView.settings.domStorageEnabled = true
        webView.settings.allowFileAccess = true
        webView.settings.mediaPlaybackRequiresUserGesture = false
        webView.settings.databaseEnabled = true
        webView.settings.loadWithOverviewMode = true
        webView.settings.useWideViewPort = true
        webView.webChromeClient = WebChromeClient()
        webView.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                Log.d(TAG, "Page loaded: $url")
            }
        }

        // Extract bundled FFmpeg binary
        extractFFmpeg()

        // Start the Python FastAPI server in background
        startPythonServer()
    }

    private fun extractFFmpeg() {
        executor.execute {
            try {
                val ffmpegDir = File(filesDir, "ffmpeg")
                ffmpegDir.mkdirs()

                val ffmpegFile = File(ffmpegDir, "ffmpeg")
                if (!ffmpegFile.exists()) {
                    assets.open("ffmpeg/ffmpeg").use { input ->
                        FileOutputStream(ffmpegFile).use { output ->
                            input.copyTo(output)
                        }
                    }
                    ffmpegFile.setExecutable(true)
                    Log.d(TAG, "FFmpeg extracted to ${ffmpegFile.absolutePath}")
                }

                val ffprobeFile = File(ffmpegDir, "ffprobe")
                if (!ffprobeFile.exists()) {
                    assets.open("ffmpeg/ffprobe").use { input ->
                        FileOutputStream(ffprobeFile).use { output ->
                            input.copyTo(output)
                        }
                    }
                    ffprobeFile.setExecutable(true)
                }

                System.setProperty("CLIPEDIT_FFMPEG_DIR", ffmpegDir.absolutePath)
            } catch (e: Exception) {
                Log.e(TAG, "FFmpeg extraction failed (non-fatal)", e)
            }
        }
    }

    private fun startPythonServer() {
        executor.execute {
            try {
                Log.d(TAG, "Starting Python server...")
                val python = com.chaquo.python.Python.start()

                // Set environment for the Python process
                val ffmpegDir = System.getProperty("CLIPEDIT_FFMPEG_DIR") ?: ""
                if (ffmpegDir.isNotEmpty()) {
                    python.getModule("os").callAttr("environ", "PATH").also { pathVar ->
                        val currentPath = pathVar.toString()
                        python.getModule("os").callAttr("environ", "PATH",
                            "$ffmpegDir:$currentPath")
                    }
                }

                val uploadDir = File(filesDir, "uploads").absolutePath
                python.getModule("os").callAttr("environ", "UPLOAD_DIR", uploadDir)
                python.getModule("os").callAttr("environ", "PORT", "8000")
                python.getModule("os").callAttr("environ", "HOST", "127.0.0.1")

                File(uploadDir).mkdirs()

                // Launch the server via our launcher module
                python.getModule("launcher").callAttr("start")

                Log.d(TAG, "Python server start initiated")
            } catch (e: Exception) {
                Log.e(TAG, "Failed to start Python server", e)
                runOnUiThread {
                    Toast.makeText(this,
                        "Server error: ${e.message}",
                        Toast.LENGTH_LONG).show()
                }
            }
        }

        // Poll for server readiness, then load WebView
        Thread {
            var attempts = 0
            while (attempts < 30) {
                try {
                    val socket = java.net.Socket("127.0.0.1", 8000)
                    socket.close()
                    Log.d(TAG, "Server ready")
                    runOnUiThread {
                        webView.loadUrl("http://127.0.0.1:8000")
                    }
                    return@Thread
                } catch (_: Exception) {
                    attempts++
                    Thread.sleep(1000)
                }
            }
            runOnUiThread {
                webView.loadDataWithBaseURL(null,
                    """<html><body style='color:white;background:#120e2e;padding:40px;font-family:sans-serif;text-align:center'>
                    <h2>Server startup timed out</h2>
                    <p>Tap Retry to try again.</p>
                    <button onclick='location.reload()' style='padding:12px 24px;border-radius:8px;background:#7C3AED;color:white;border:none;margin-top:20px;font-size:18px'>Retry</button>
                    </body></html>""",
                    "text/html", "UTF-8")
            }
        }.start()
    }

    override fun onBackPressed() {
        if (webView.canGoBack()) webView.goBack()
        else super.onBackPressed()
    }

    override fun onDestroy() {
        super.onDestroy()
        executor.shutdownNow()
    }
}
