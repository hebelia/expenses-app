package ar.misgastos.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Lo que la app (en web/) puede pedirle al móvil. */
class Puente {
    static final String ORIGEN = "https://app.misgastos.invalid/";
    private static final ExecutorService RED = Executors.newFixedThreadPool(5);
    private static final String CANAL = "gastos";

    protected final Context contexto;
    protected final WebView vista;
    private final Almacen almacen;
    private volatile boolean cerrado;

    Puente(Context c, WebView v) {
        contexto = c;
        vista = v;
        almacen = new Almacen(c);
    }

    /** Conecta la vista con los archivos de la app. La vista no puede cargar nada de internet. */
    @SuppressWarnings("SetJavaScriptEnabled")
    void cargar(String pagina) {
        vista.getSettings().setJavaScriptEnabled(true);
        vista.getSettings().setAllowFileAccess(false);
        vista.getSettings().setAllowContentAccess(false);
        vista.getSettings().setTextZoom((int) (contexto.getResources().getConfiguration().fontScale * 100));
        vista.addJavascriptInterface(this, "Nativo");
        vista.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return archivo(r.getUrl());
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                alCaer();
                return true;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return true;
            }
        });
        vista.loadUrl(ORIGEN + pagina);
    }

    private WebResourceResponse archivo(Uri u) {
        String ruta = u.getPath() == null ? "" : u.getPath().substring(1);
        try {
            if (!u.toString().startsWith(ORIGEN)) throw new IOException();
            String tipo = ruta.endsWith(".html") ? "text/html" : ruta.endsWith(".js") ? "text/javascript"
                    : ruta.endsWith(".css") ? "text/css" : "font/woff2";
            return new WebResourceResponse(tipo, "utf-8", contexto.getAssets().open(ruta));
        } catch (IOException e) {
            WebResourceResponse no = new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
            no.setStatusCodeAndReasonPhrase(404, "No existe");
            return no;
        }
    }

    /** Android cerró el proceso que dibuja la vista, por ejemplo por falta de memoria. */
    void alCaer() {}

    void cerrar() {
        cerrado = true;
        vista.destroy();
    }

    void llamar(String js) {
        vista.post(() -> {
            if (!cerrado) vista.evaluateJavascript(js, null);
        });
    }

    @JavascriptInterface
    public String leer(String nombre) {
        return almacen.leer(nombre);
    }

    @JavascriptInterface
    public boolean guardar(String nombre, String texto) {
        return almacen.guardar(nombre, texto);
    }

    @JavascriptInterface
    public boolean hayClave() {
        return almacen.hayClave();
    }

    @JavascriptInterface
    public boolean guardarClave(String clave) {
        return almacen.guardarClave(clave);
    }

    @JavascriptInterface
    public void borrarClave() {
        almacen.borrarClave();
        LecturaAutomatica.cancelar(contexto);
    }

    @JavascriptInterface
    public void pedir(int id, String ruta, String cuerpo, String claveNueva) {
        RED.execute(() -> {
            MercadoPago.Respuesta r = MercadoPago.pedir(ruta, cuerpo, claveNueva.isEmpty() ? almacen.clave() : claveNueva);
            llamar("puenteResponder(" + id + "," + r.codigo + "," + JSONObject.quote(r.texto) + ")");
        });
    }

    @JavascriptInterface
    public void nube(int id, String ref, String llave, String funcion, String cuerpo) {
        RED.execute(() -> {
            MercadoPago.Respuesta r = Nube.pedir(ref, llave, funcion, cuerpo);
            llamar("puenteResponder(" + id + "," + r.codigo + "," + JSONObject.quote(r.texto) + ")");
        });
    }

    /** Dólar cripto de un día, o el de ahora si "dia" está vacío. */
    @JavascriptInterface
    public void cotizar(int id, String dia) {
        RED.execute(() -> {
            MercadoPago.Respuesta r = Cotizacion.pedir(dia);
            llamar("puenteResponder(" + id + "," + r.codigo + "," + JSONObject.quote(r.texto) + ")");
        });
    }

    @JavascriptInterface
    public void avisar(String destino, String titulo, String texto) {
        avisar(contexto, destino, titulo, texto);
    }

    static void avisar(Context contexto, String destino, String titulo, String texto) {
        if (!contexto.getSystemService(NotificationManager.class).areNotificationsEnabled()) return;
        NotificationManager nm = contexto.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CANAL, contexto.getString(R.string.canal), NotificationManager.IMPORTANCE_DEFAULT));
        Intent abrir = new Intent(contexto, Pantalla.class).putExtra("destino", destino).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        nm.notify(destino.hashCode(), new Notification.Builder(contexto, CANAL)
                .setSmallIcon(R.drawable.aviso)
                .setColor(0xFF0B57D0)
                .setContentTitle(titulo)
                .setContentText(texto)
                .setStyle(new Notification.BigTextStyle().bigText(texto))
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setContentIntent(PendingIntent.getActivity(contexto, destino.hashCode(), abrir, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE))
                .setAutoCancel(true)
                .build());
    }

    @JavascriptInterface
    public boolean permisoAvisos() {
        return contexto.getSystemService(NotificationManager.class).areNotificationsEnabled();
    }

    @JavascriptInterface
    public void programar() {
        LecturaAutomatica.programar(contexto);
    }

    @JavascriptInterface
    public String version() {
        return Actualizador.resumen(contexto);
    }

    @JavascriptInterface
    public void buscarVersion() {
        Actualizador.buscar(contexto.getApplicationContext(), true);
    }

    /** Los ajustes de la app en Android: batería, permisos y avisos. */
    @JavascriptInterface
    public void ajustesDelMovil() {
        contexto.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + contexto.getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
    }

    // Lo que sigue solo tiene sentido con la pantalla abierta o en segundo plano: cada uno lo completa.

    @JavascriptInterface
    public void pedirPermisoAvisos() {}

    @JavascriptInterface
    public void actualizar() {}

    @JavascriptInterface
    public void elegirArchivo() {}

    @JavascriptInterface
    public void compartir(String texto) {}

    @JavascriptInterface
    public void terminar() {}

    @JavascriptInterface
    public void abrir(String url) {}

    @JavascriptInterface
    public void tema(boolean oscuro) {}

    static String permisoDeAvisos() {
        return Build.VERSION.SDK_INT >= 33 ? Manifest.permission.POST_NOTIFICATIONS : null;
    }
}
