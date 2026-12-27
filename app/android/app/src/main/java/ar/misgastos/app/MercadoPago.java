package ar.misgastos.app;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Único lugar que habla con Mercado Pago. Solo deja pasar consultas y el pedido de un reporte. */
final class MercadoPago {
    static final class Respuesta {
        final int codigo;
        final String texto;

        Respuesta(int codigo, String texto) {
            this.codigo = codigo;
            this.texto = texto;
        }
    }

    private MercadoPago() {}

    /** Así la app no puede pagar ni transferir, aunque tuviera un error en otra parte. */
    static boolean permitida(String ruta, boolean conCuerpo) {
        if (conCuerpo) return ruta.equals("/v1/account/settlement_report");
        return ruta.equals("/users/me")
                || ruta.startsWith("/v1/payments/search?")
                || ruta.matches("/v1/payments/[0-9]+")
                || ruta.startsWith("/v1/account/settlement_report/search?")
                || ruta.matches("/v1/account/settlement_report/[A-Za-z0-9_.%-]+\\.csv");
    }

    /** Código 0 = sin conexión. */
    static Respuesta pedir(String ruta, String cuerpo, String clave) {
        boolean conCuerpo = !cuerpo.isEmpty();
        if (!permitida(ruta, conCuerpo)) return new Respuesta(403, "");
        if (clave == null || clave.isEmpty() || !clave.matches("[\\w-]+")) return new Respuesta(401, "");
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL("https://api.mercadopago.com" + ruta).openConnection();
            c.setConnectTimeout(20_000);
            c.setReadTimeout(60_000);
            c.setInstanceFollowRedirects(false);
            c.setRequestProperty("Authorization", "Bearer " + clave);
            if (conCuerpo) {
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                try (OutputStream o = c.getOutputStream()) {
                    o.write(cuerpo.getBytes(StandardCharsets.UTF_8));
                }
            }
            int codigo = c.getResponseCode();
            try (InputStream i = codigo >= 400 ? c.getErrorStream() : c.getInputStream()) {
                return new Respuesta(codigo, texto(i));
            }
        } catch (IOException e) {
            return new Respuesta(0, "");
        } finally {
            if (c != null) c.disconnect();
        }
    }

    private static String texto(InputStream i) throws IOException {
        if (i == null) return "";
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        byte[] b = new byte[16_384];
        for (int n; (n = i.read(b)) > 0; ) o.write(b, 0, n);
        return new String(o.toByteArray(), StandardCharsets.UTF_8);
    }
}
