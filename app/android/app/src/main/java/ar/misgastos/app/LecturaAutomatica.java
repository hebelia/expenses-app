package ar.misgastos.app;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

/** Android la despierta más o menos cada hora, con internet, aunque la app esté cerrada. */
public class LecturaAutomatica extends JobService {
    private static final int ID = 1;
    private static final long HORA = 60 * 60_000L;
    private static final long TOPE = 8 * 60_000L;
    private static LecturaAutomatica actual;

    private final Handler principal = new Handler(Looper.getMainLooper());
    private JobParameters trabajo;
    private Puente puente;

    static void programar(Context c) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        if (js.getPendingJob(ID) != null) return;
        js.schedule(new JobInfo.Builder(ID, new ComponentName(c, LecturaAutomatica.class))
                .setPeriodic(HORA)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true)
                .build());
    }

    static void cancelar(Context c) {
        c.getSystemService(JobScheduler.class).cancel(ID);
    }

    /** Termina la lectura en curso: porque acabó o porque se abrió la pantalla, que hace la suya. */
    static void terminarActual() {
        if (actual != null) actual.fin();
    }

    @Override
    public boolean onStartJob(JobParameters p) {
        if (!new Almacen(this).hayClave()) return false;
        trabajo = p;
        actual = this;
        principal.postDelayed(this::fin, TOPE);
        if (Pantalla.leer()) return true; // la app sigue abierta: lee ella y avisa al terminar
        puente = new Puente(getApplicationContext(), new WebView(getApplicationContext())) {
            @Override
            @JavascriptInterface
            public void terminar() {
                principal.post(LecturaAutomatica.this::fin);
            }

            @Override
            void alCaer() {
                fin();
            }
        };
        puente.cargar("segundo-plano.html");
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters p) {
        limpiar();
        return false; // al ser periódica, vuelve sola en la próxima hora
    }

    private void fin() {
        if (trabajo == null) return;
        JobParameters p = trabajo;
        limpiar();
        jobFinished(p, false);
    }

    private void limpiar() {
        principal.removeCallbacksAndMessages(null);
        if (puente != null) puente.cerrar();
        puente = null;
        trabajo = null;
        if (actual == this) actual = null;
    }
}
