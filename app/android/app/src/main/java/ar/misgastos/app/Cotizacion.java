package ar.misgastos.app;

import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** Consulta pública del dólar cripto. Solo sale la fecha: nunca montos, clave ni otro dato de la persona. */
final class Cotizacion {
    private Cotizacion() {}

    static String direccion(String dia) {
        if (dia.isEmpty()) return "https://dolarapi.com/v1/dolares/cripto";
        if (!dia.matches("20[0-9]{2}-[0-9]{2}-[0-9]{2}")) return null;
        return "https://api.argentinadatos.com/v1/cotizaciones/dolares/cripto/" + dia.replace('-', '/');
    }

    static MercadoPago.Respuesta pedir(String dia) {
        String direccion = direccion(dia);
        if (direccion == null) return new MercadoPago.Respuesta(403, "");
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(direccion).openConnection();
            c.setConnectTimeout(20_000);
            c.setReadTimeout(20_000);
            int codigo = c.getResponseCode();
            try (InputStream i = codigo >= 400 ? null : c.getInputStream()) {
                return new MercadoPago.Respuesta(codigo, MercadoPago.texto(i));
            }
        } catch (IOException e) {
            return new MercadoPago.Respuesta(0, "");
        } finally {
            if (c != null) c.disconnect();
        }
    }
}
