package ar.misgastos.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/** La única pantalla: muestra web/index.html y le presta las funciones del móvil. */
public class Pantalla extends Activity {
    private static Pantalla actual;
    private static long ultimaCaida;
    private static final int ARCHIVO = 2;
    private static final int TOPE_ARCHIVO = 10_000_000;
    private Puente puente;
    private View arriba;
    private View abajo;
    private boolean visible;

    /** Lee desde la pantalla si existe, aunque no esté a la vista. */
    static boolean leer() {
        if (actual == null) return false;
        actual.puente.llamar("window.app ? app.lecturaAutomatica() : Nativo.terminar()");
        return true;
    }

    static boolean aLaVista() {
        Pantalla p = actual;
        return p != null && p.visible;
    }

    static void versionCambio() {
        Pantalla p = actual;
        if (p != null) p.puente.llamar("window.app && app.versionCambio()");
    }

    /** Abre la confirmación de Android si la app está a la vista. */
    static boolean mostrar(Intent i) {
        if (!aLaVista()) return false;
        actual.startActivity(i);
        return true;
    }

    @Override
    protected void onCreate(Bundle estado) {
        super.onCreate(estado);
        LecturaAutomatica.terminarActual();
        actual = this;
        if (new Almacen(this).hayClave()) LecturaAutomatica.programar(this);
        BuscarVersion.programar(this);

        WebView web = new WebView(this);
        web.setBackgroundColor(0);
        arriba = new View(this);
        abajo = new View(this);
        LinearLayout todo = new LinearLayout(this);
        todo.setOrientation(LinearLayout.VERTICAL);
        todo.addView(arriba, ViewGroup.LayoutParams.MATCH_PARENT, 0);
        todo.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        todo.addView(abajo, ViewGroup.LayoutParams.MATCH_PARENT, 0);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            todo.setOnApplyWindowInsetsListener((v, in) -> {
                Insets barras = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                Insets teclado = in.getInsets(WindowInsets.Type.ime());
                alto(arriba, barras.top);
                alto(abajo, Math.max(barras.bottom, teclado.bottom));
                todo.setPadding(barras.left, 0, barras.right, 0);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(todo);

        puente = new Puente(this, web) {
            @Override
            @JavascriptInterface
            public void pedirPermisoAvisos() {
                runOnUiThread(Pantalla.this::pedirPermiso);
            }

            @Override
            @JavascriptInterface
            public void terminar() {
                runOnUiThread(LecturaAutomatica::terminarActual);
            }

            @Override
            @JavascriptInterface
            public void elegirArchivo() {
                runOnUiThread(Pantalla.this::elegirArchivo);
            }

            @Override
            @JavascriptInterface
            public void actualizar() {
                runOnUiThread(Pantalla.this::actualizar);
            }

            @Override
            void alCaer() {
                // Una vez se arregla sola. Si se repite enseguida, mejor decirlo que quedarse en un bucle.
                long ahora = SystemClock.elapsedRealtime();
                boolean seRepite = ultimaCaida > 0 && ahora - ultimaCaida < 60_000;
                ultimaCaida = ahora;
                if (seRepite) mostrarError();
                else recreate();
            }

            @Override
            @JavascriptInterface
            public void abrir(String url) {
                if (url.startsWith("https://www.mercadopago.com.ar/")) startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            }

            @Override
            @JavascriptInterface
            public void compartir(String texto) {
                startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, texto), null));
            }

            @Override
            @JavascriptInterface
            public void tema(boolean oscuro) {
                runOnUiThread(() -> pintarBarras(oscuro));
            }
        };
        pintarBarras((getResources().getConfiguration().uiMode & 0x30) == 0x20);
        puente.cargar("index.html" + destino(getIntent()));

        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::atras);
        }
    }

    /** Abre el selector de Android. La app solo puede leer el archivo que la persona elige. */
    @SuppressWarnings("deprecation")
    private void elegirArchivo() {
        try {
            startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), ARCHIVO);
        } catch (ActivityNotFoundException e) {
            entregarArchivo("", "");
        }
    }

    @Override
    protected void onActivityResult(int pedido, int resultado, Intent datos) {
        super.onActivityResult(pedido, resultado, datos);
        if (pedido != ARCHIVO || resultado != RESULT_OK || datos == null || datos.getData() == null) return;
        Uri u = datos.getData();
        new Thread(() -> {
            String nombre = "", texto = "";
            try (Cursor c = getContentResolver().query(u, new String[] {OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                if (c != null && c.moveToFirst() && c.getString(0) != null) nombre = c.getString(0);
            } catch (RuntimeException e) {
                // Sin nombre también sirve.
            }
            try (InputStream i = getContentResolver().openInputStream(u)) {
                ByteArrayOutputStream o = new ByteArrayOutputStream();
                byte[] b = new byte[16_384];
                for (int n; i != null && (n = i.read(b)) > 0; ) {
                    o.write(b, 0, n);
                    if (o.size() > TOPE_ARCHIVO) throw new IOException("demasiado grande");
                }
                texto = new String(o.toByteArray(), StandardCharsets.UTF_8);
            } catch (IOException | RuntimeException e) {
                texto = "";
            }
            entregarArchivo(nombre, texto);
        }).start();
    }

    /** Si Android cerró la pantalla mientras se elegía, espera a que la app vuelva a cargar. */
    private void entregarArchivo(String nombre, String texto) {
        puente.llamar("(function f(n){window.app?app.archivo(" + JSONObject.quote(nombre) + "," + JSONObject.quote(texto) + "):n&&setTimeout(f,200,n-1)})(50)");
    }

    private void actualizar() {
        if (Actualizador.permiso(this)) {
            Actualizador.instalar(getApplicationContext());
            return;
        }
        Actualizador.esperarPermiso(this);
        startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
    }

    private void mostrarError() {
        TextView t = new TextView(this);
        t.setText(R.string.no_abre);
        t.setTextSize(18);
        t.setGravity(Gravity.CENTER);
        t.setPadding(64, 64, 64, 64);
        setContentView(t);
    }

    private static void alto(View v, int px) {
        if (v.getLayoutParams().height == px) return;
        v.getLayoutParams().height = px;
        v.requestLayout();
    }

    @SuppressWarnings("deprecation")
    private void pintarBarras(boolean oscuro) {
        int fondo = oscuro ? 0xFF131314 : 0xFFF8FAFD, barra = oscuro ? 0xFF282A2C : 0xFFE9EEF6;
        View raiz = getWindow().getDecorView();
        raiz.setBackgroundColor(fondo);
        arriba.setBackgroundColor(fondo);
        abajo.setBackgroundColor(barra);
        getWindow().setStatusBarColor(fondo);
        getWindow().setNavigationBarColor(barra);
        int claras = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        raiz.setSystemUiVisibility(oscuro ? raiz.getSystemUiVisibility() & ~claras : raiz.getSystemUiVisibility() | claras);
    }

    private static String destino(Intent i) {
        String d = i == null ? null : i.getStringExtra("destino");
        return d != null && d.matches("[a-z]+") ? "#" + d : "";
    }

    private void pedirPermiso() {
        String permiso = Puente.permisoDeAvisos();
        if (puente.permisoAvisos()) return;
        if (permiso != null && checkSelfPermission(permiso) != PackageManager.PERMISSION_GRANTED
                && (!getPreferences(MODE_PRIVATE).getBoolean("pedido", false) || shouldShowRequestPermissionRationale(permiso))) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("pedido", true).apply();
            requestPermissions(new String[] {permiso}, 1);
        } else {
            // Ya lo rechazó: Android solo permite cambiarlo en los ajustes.
            startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
        }
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        String d = destino(i);
        if (!d.isEmpty()) puente.llamar("window.app && app.ir('" + d.substring(1) + "')");
    }

    @Override
    protected void onStart() {
        super.onStart();
        visible = true;
        Actualizador.buscar(getApplicationContext(), false);
    }

    @Override
    protected void onStop() {
        visible = false;
        BuscarVersion.alSalir(getApplicationContext());
        super.onStop();
    }

    @Override
    protected void onResume() {
        super.onResume();
        Actualizador.seguirSiHayPermiso(getApplicationContext());
        puente.llamar("window.app && (app.permisoCambio(), app.alVolver())");
    }

    /** Hasta Android 12. Desde Android 13 se usa la función registrada en onCreate. */
    @Override
    @SuppressWarnings("deprecation")
    @SuppressLint("GestureBackNavigation")
    public void onBackPressed() {
        atras();
    }

    private void atras() {
        puente.vista.evaluateJavascript("!!(window.app && app.atras())", r -> {
            if (!"true".equals(r)) moveTaskToBack(true);
        });
    }

    @Override
    protected void onDestroy() {
        if (actual == this) actual = null;
        puente.cerrar();
        super.onDestroy();
    }
}
