package ar.misgastos.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import android.util.Base64;
import android.util.Log;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Guarda los datos en archivos privados de la app y la clave de Mercado Pago cifrada con Android Keystore. */
final class Almacen {
    private static final String LLAVE = "clave_mercado_pago";
    private final Context contexto;

    Almacen(Context c) {
        contexto = c.getApplicationContext();
    }

    private AtomicFile archivo(String nombre) {
        if (!nombre.matches("[a-z]{1,20}")) throw new IllegalArgumentException("nombre");
        return new AtomicFile(new File(contexto.getFilesDir(), nombre + ".json"));
    }

    synchronized String leer(String nombre) {
        AtomicFile a = archivo(nombre);
        try {
            return new String(a.readFully(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            return null;
        }
    }

    synchronized boolean guardar(String nombre, String texto) {
        AtomicFile a = archivo(nombre);
        FileOutputStream f = null;
        try {
            f = a.startWrite();
            f.write(texto.getBytes(StandardCharsets.UTF_8));
            a.finishWrite(f);
            return true;
        } catch (IOException e) {
            if (f != null) a.failWrite(f);
            return false;
        }
    }

    private SharedPreferences cofre() {
        return contexto.getSharedPreferences("cofre", Context.MODE_PRIVATE);
    }

    private SecretKey llave() throws GeneralSecurityException, IOException {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        SecretKey k = (SecretKey) ks.getKey(LLAVE, null);
        if (k != null) return k;
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        g.init(new KeyGenParameterSpec.Builder(LLAVE, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build());
        return g.generateKey();
    }

    boolean hayClave() {
        return cofre().contains("dato");
    }

    boolean guardarClave(String clave) {
        try {
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, llave());
            byte[] dato = c.doFinal(clave.getBytes(StandardCharsets.UTF_8));
            return cofre().edit()
                    .putString("vector", Base64.encodeToString(c.getIV(), Base64.NO_WRAP))
                    .putString("dato", Base64.encodeToString(dato, Base64.NO_WRAP))
                    .commit();
        } catch (GeneralSecurityException | IOException e) {
            Log.e("MisGastos", "No se pudo cifrar la clave: " + e.getClass().getSimpleName());
            return false;
        }
    }

    /** Solo para agregarla a las consultas. Nunca se entrega a la pantalla. */
    String clave() {
        String dato = cofre().getString("dato", null);
        if (dato == null) return null;
        try {
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, llave(), new GCMParameterSpec(128, Base64.decode(cofre().getString("vector", ""), Base64.NO_WRAP)));
            return new String(c.doFinal(Base64.decode(dato, Base64.NO_WRAP)), StandardCharsets.UTF_8);
        } catch (GeneralSecurityException | IOException | IllegalArgumentException e) {
            Log.e("MisGastos", "No se pudo leer la clave: " + e.getClass().getSimpleName());
            return null;
        }
    }

    void borrarClave() {
        cofre().edit().clear().commit();
    }
}
