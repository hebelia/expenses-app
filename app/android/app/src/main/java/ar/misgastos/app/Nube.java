package ar.misgastos.app;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** La base compartida de Supabase. Solo llama a las funciones de base.sql, y lo personal llega aquí ya cifrado. */
final class Nube {
    private Nube() {}

    static String direccion(String ref, String funcion) {
        if (!ref.matches("[a-z0-9]{20}") || !funcion.matches("mg_[a-z]{4,10}")) return null;
        return "https://" + ref + ".supabase.co/rest/v1/rpc/" + funcion;
    }

    static MercadoPago.Respuesta pedir(String ref, String llave, String funcion, String cuerpo) {
        String direccion = direccion(ref, funcion);
        if (direccion == null || !llave.matches("[\\w.-]+")) return new MercadoPago.Respuesta(403, "");
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(direccion).openConnection();
            c.setConnectTimeout(20_000);
            c.setReadTimeout(30_000);
            c.setInstanceFollowRedirects(false);
            c.setRequestProperty("apikey", llave);
            c.setRequestProperty("Content-Type", "application/json");
            c.setDoOutput(true);
            try (OutputStream o = c.getOutputStream()) {
                o.write(cuerpo.getBytes(StandardCharsets.UTF_8));
            }
            int codigo = c.getResponseCode();
            try (InputStream i = codigo >= 400 ? c.getErrorStream() : c.getInputStream()) {
                return new MercadoPago.Respuesta(codigo, MercadoPago.texto(i));
            }
        } catch (IOException e) {
            return new MercadoPago.Respuesta(0, "");
        } finally {
            if (c != null) c.disconnect();
        }
    }
}
