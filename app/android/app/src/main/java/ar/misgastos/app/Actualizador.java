package ar.misgastos.app;

import android.app.ActivityManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Log;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Busca versiones nuevas de la app, las revisa y las instala encima. Los datos y la clave se conservan.
 * Lee version.json de la dirección "origen_versiones" (un repositorio público). Si está vacía, no busca nada.
 */
final class Actualizador {
    private static final ExecutorService COLA = Executors.newSingleThreadExecutor();
    private static final long CADA = 60 * 60_000L;
    private static final long ESPERA_PERMISO = 10 * 60_000L;
    private static final int TOPE = 30_000_000;

    /** Vacío, "buscando", "instalando" o "error": lo muestra la pantalla. */
    private static volatile String estado = "";

    /** Qué falló, para decirlo en la pantalla: "red", "servidor", "archivo", "espacio", "bloqueada", "choque" o "android". */
    private static volatile String motivo = "";

    private Actualizador() {}

    static boolean activo(Context c) {
        return !c.getString(R.string.origen_versiones).isEmpty();
    }

    private static SharedPreferences notas(Context c) {
        return c.getSharedPreferences("version", Context.MODE_PRIVATE);
    }

    @SuppressWarnings("deprecation")
    private static PackageInfo instalada(Context c) {
        try {
            return c.getPackageManager().getPackageInfo(c.getPackageName(), PackageManager.GET_SIGNATURES);
        } catch (PackageManager.NameNotFoundException e) {
            throw new IllegalStateException(e);
        }
    }

    @SuppressWarnings("deprecation")
    private static long codigo(PackageInfo p) {
        return Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode;
    }

    /** La versión nueva que encontró la última búsqueda, o null si ya está al día. */
    private static JSONObject nueva(Context c) {
        try {
            JSONObject n = new JSONObject(notas(c).getString("nueva", "{}"));
            return n.optLong("codigo") > codigo(instalada(c)) ? n : null;
        } catch (JSONException e) {
            return null;
        }
    }

    /** Lo que necesita saber la pantalla. */
    static String resumen(Context c) {
        try {
            JSONObject n = nueva(c);
            return new JSONObject()
                    .put("activo", activo(c))
                    .put("nombre", instalada(c).versionName)
                    .put("estado", estado)
                    .put("motivo", motivo)
                    .put("permiso", permiso(c))
                    .put("sola", sola(c))
                    .put("nueva", n == null ? JSONObject.NULL : n.optString("nombre"))
                    .put("novedades", n == null ? "" : n.optString("novedades"))
                    .toString();
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    static boolean permiso(Context c) {
        return c.getPackageManager().canRequestPackageInstalls();
    }

    /** Si puede actualizarse sin que nadie toque nada: "si", o lo que falta: "permiso", "bateria" o "android". */
    private static String sola(Context c) {
        if (Build.VERSION.SDK_INT < 31) return "android";
        if (!permiso(c)) return "permiso";
        return c.getSystemService(ActivityManager.class).isBackgroundRestricted() ? "bateria" : "si";
    }

    /** Hay una versión nueva y Android deja instalarla sin preguntar. */
    static boolean lista(Context c) {
        return activo(c) && Build.VERSION.SDK_INT >= 31 && permiso(c) && nueva(c) != null;
    }

    private static void poner(String e) {
        estado = e;
        Pantalla.versionCambio();
    }

    /** Al abrir la app: como mucho una vez por hora. Si la persona lo pide, siempre. */
    static void buscar(Context c, boolean pedida) {
        long falta = notas(c).getLong("ultima", 0) + CADA - System.currentTimeMillis();
        if (!activo(c) || (!pedida && falta > 0 && falta <= CADA)) return;
        COLA.execute(() -> {
            if (pedida) poner("buscando");
            boolean bien = consultar(c);
            poner(pedida && !bien ? "error" : "");
        });
    }

    /** Con la app cerrada: instala sola si Android lo permite. Si no, avisa una vez por versión. */
    static void enSegundoPlano(Context c, Runnable alTerminar) {
        COLA.execute(() -> {
            try {
                if (!consultar(c)) return;
                JSONObject n = nueva(c);
                if (n == null || Pantalla.aLaVista()) return;
                if (Build.VERSION.SDK_INT >= 31 && permiso(c)) instalarAhora(c, n);
                else avisar(c);
            } finally {
                alTerminar.run();
            }
        });
    }

    static void avisar(Context c) {
        JSONObject n = nueva(c);
        if (n == null || notas(c).getLong("avisada", 0) == n.optLong("codigo")) return;
        notas(c).edit().putLong("avisada", n.optLong("codigo")).apply();
        Puente.avisar(c, "actualizar", c.getString(R.string.hay_version), c.getString(R.string.toca_actualizar));
    }

    /** La persona tocó "Actualizar". */
    static void instalar(Context c) {
        notas(c).edit().remove("permiso").apply();
        COLA.execute(() -> {
            poner("instalando");
            // La versión anotada puede tener una hora: se vuelve a mirar cuál es la última antes de bajarla.
            boolean bien = consultar(c);
            JSONObject n = nueva(c);
            if (n == null) poner(bien ? "" : "error");
            else if (!instalarAhora(c, n)) poner("error");
        });
    }

    /** Android puede cerrar la app al dar el permiso: se anota para seguir al volver. */
    static void esperarPermiso(Context c) {
        notas(c).edit().putLong("permiso", System.currentTimeMillis()).commit();
    }

    static void seguirSiHayPermiso(Context c) {
        long desde = notas(c).getLong("permiso", 0);
        if (desde == 0) return;
        if (permiso(c) && System.currentTimeMillis() - desde < ESPERA_PERMISO) instalar(c);
        else notas(c).edit().remove("permiso").apply();
    }

    /** Lo llama Android al terminar de instalar, si no se pudo. */
    static void fallo(int codigo) {
        Log.e("MisGastos", "Android no instaló la versión nueva: " + codigo);
        motivo = codigo == PackageInstaller.STATUS_FAILURE_STORAGE ? "espacio"
                : codigo == PackageInstaller.STATUS_FAILURE_BLOCKED ? "bloqueada"
                : codigo == PackageInstaller.STATUS_FAILURE_CONFLICT ? "choque" : "android";
        poner("error");
    }

    static void cancelada() {
        poner("");
    }

    private static boolean consultar(Context c) {
        try {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            bajar(c, "version.json", o, 20_000);
            JSONObject n = new JSONObject(new String(o.toByteArray(), StandardCharsets.UTF_8));
            if (n.getLong("codigo") <= 0 || !n.getString("archivo").matches("[a-z0-9.-]{1,60}\\.apk") || !n.getString("sha256").matches("[0-9a-f]{64}")) throw new JSONException("version.json");
            notas(c).edit().putString("nueva", n.toString()).putLong("ultima", System.currentTimeMillis()).apply();
            return true;
        } catch (IOException | JSONException e) {
            motivo = motivoDe(e);
            Log.w("MisGastos", "No se pudo buscar una versión nueva: " + e.getClass().getSimpleName());
            return false;
        }
    }

    /** El servidor respondió, pero no con el archivo. */
    private static final class Respondio extends IOException {
        Respondio(String que) {
            super(que);
        }
    }

    private static String motivoDe(Exception e) {
        if (e instanceof Respondio || e instanceof JSONException) return "servidor";
        String que = String.valueOf(e.getMessage());
        if (que.contains("ENOSPC") || que.contains("No space")) return "espacio";
        return e instanceof IOException ? "red" : "android";
    }

    private static void bajar(Context c, String archivo, OutputStream salida, int tope) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(c.getString(R.string.origen_versiones) + archivo).openConnection();
        try {
            h.setConnectTimeout(20_000);
            h.setReadTimeout(60_000);
            h.setInstanceFollowRedirects(false);
            h.setUseCaches(false);
            if (h.getResponseCode() != 200) throw new Respondio("respuesta " + h.getResponseCode());
            try (InputStream i = h.getInputStream()) {
                byte[] b = new byte[16_384];
                int total = 0;
                for (int n; (n = i.read(b)) > 0; ) {
                    total += n;
                    if (total > tope) throw new Respondio("demasiado grande");
                    salida.write(b, 0, n);
                }
            }
        } finally {
            h.disconnect();
        }
    }

    private static boolean instalarAhora(Context c, JSONObject n) {
        File f = new File(c.getCacheDir(), "nueva.apk");
        try {
            try (FileOutputStream o = new FileOutputStream(f)) {
                bajar(c, n.getString("archivo"), o, TOPE);
            }
            byte[] apk = Files.readAllBytes(f.toPath());
            if (!esNuestra(c, f, apk, n)) {
                Log.e("MisGastos", "La versión descargada no es válida: no se instala");
                motivo = "archivo";
                return false;
            }
            entregar(c, apk);
            return true;
        } catch (IOException | JSONException | GeneralSecurityException | RuntimeException e) {
            motivo = motivoDe(e);
            Log.e("MisGastos", "No se pudo instalar: " + e.getClass().getSimpleName());
            return false;
        } finally {
            f.delete();
        }
    }

    /** Misma app, misma firma que la instalada, más nueva y completa. Android vuelve a comprobar la firma al instalar. */
    @SuppressWarnings("deprecation")
    private static boolean esNuestra(Context c, File f, byte[] apk, JSONObject n) throws GeneralSecurityException, JSONException {
        StringBuilder huella = new StringBuilder();
        for (byte b : MessageDigest.getInstance("SHA-256").digest(apk)) huella.append(String.format("%02x", b));
        if (!huella.toString().equals(n.getString("sha256"))) return false;
        PackageInfo baja = c.getPackageManager().getPackageArchiveInfo(f.getPath(), PackageManager.GET_SIGNATURES);
        PackageInfo actual = instalada(c);
        return baja != null && baja.signatures != null && baja.signatures.length > 0
                && baja.packageName.equals(actual.packageName)
                && Arrays.equals(baja.signatures, actual.signatures)
                && codigo(baja) == n.getLong("codigo")
                && codigo(baja) > codigo(actual);
    }

    private static void entregar(Context c, byte[] apk) throws IOException {
        PackageInstaller instalador = c.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        p.setAppPackageName(c.getPackageName());
        p.setSize(apk.length);
        if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int id = instalador.createSession(p);
        try (PackageInstaller.Session s = instalador.openSession(id)) {
            try (OutputStream o = s.openWrite("app", 0, apk.length)) {
                o.write(apk);
                s.fsync(o);
            }
            int marcas = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            s.commit(PendingIntent.getBroadcast(c, id, new Intent(c, AlInstalar.class), marcas).getIntentSender());
        } catch (IOException | RuntimeException e) {
            instalador.abandonSession(id);
            throw e;
        }
    }
}
