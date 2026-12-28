package ar.misgastos.app;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;

/** Android la despierta unas cuatro veces por día para buscar una versión nueva, aunque la app esté cerrada. */
public class BuscarVersion extends JobService {
    private static final int ID = 2;
    private static final int AL_SALIR = 3;
    private static final long CADA = 6 * 60 * 60_000L;

    static void programar(Context c) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        JobInfo puesta = js.getPendingJob(ID);
        if (!Actualizador.activo(c) || (puesta != null && puesta.getIntervalMillis() == CADA)) return;
        js.schedule(new JobInfo.Builder(ID, new ComponentName(c, BuscarVersion.class))
                .setPeriodic(CADA)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true)
                .build());
    }

    /** Al salir de la app con una versión nueva pendiente: se instala un minuto después, si nadie volvió a abrirla. */
    static void alSalir(Context c) {
        if (!Actualizador.lista(c)) return;
        c.getSystemService(JobScheduler.class).schedule(new JobInfo.Builder(AL_SALIR, new ComponentName(c, BuscarVersion.class))
                .setMinimumLatency(60_000L)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .build());
    }

    @Override
    public boolean onStartJob(JobParameters p) {
        Actualizador.enSegundoPlano(getApplicationContext(), () -> jobFinished(p, false));
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters p) {
        return false;
    }
}
