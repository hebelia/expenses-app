package ar.misgastos.app;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;

/** Android la despierta unas dos veces por día para buscar una versión nueva, aunque la app esté cerrada. */
public class BuscarVersion extends JobService {
    private static final int ID = 2;
    private static final long CADA = 12 * 60 * 60_000L;

    static void programar(Context c) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        if (!Actualizador.activo(c) || js.getPendingJob(ID) != null) return;
        js.schedule(new JobInfo.Builder(ID, new ComponentName(c, BuscarVersion.class))
                .setPeriodic(CADA)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true)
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
