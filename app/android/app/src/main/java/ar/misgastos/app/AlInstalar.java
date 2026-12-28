package ar.misgastos.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;

/** Android avisa aquí cómo va una instalación y cuándo la app quedó actualizada. */
public class AlInstalar extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        if (Intent.ACTION_MY_PACKAGE_REPLACED.equals(i.getAction())) {
            BuscarVersion.programar(c);
            if (new Almacen(c).hayClave()) LecturaAutomatica.programar(c);
            Puente.avisar(c, "actualizar", c.getString(R.string.actualizada), c.getString(R.string.toca_abrir));
            return;
        }
        int codigo = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        switch (codigo) {
            case PackageInstaller.STATUS_PENDING_USER_ACTION:
                Intent confirmar = confirmacion(i);
                if (confirmar == null || !Pantalla.mostrar(confirmar)) {
                    // Nadie está mirando: se descarta y se avisa. Al tocar el aviso se instala desde la app.
                    try {
                        c.getPackageManager().getPackageInstaller().abandonSession(i.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, 0));
                    } catch (SecurityException e) {
                        // Ya no existe.
                    }
                    Actualizador.avisar(c);
                }
                break;
            case PackageInstaller.STATUS_SUCCESS:
                break;
            case PackageInstaller.STATUS_FAILURE_ABORTED:
                Actualizador.cancelada();
                break;
            default:
                Actualizador.fallo(codigo);
        }
    }

    @SuppressWarnings("deprecation")
    private static Intent confirmacion(Intent i) {
        return Build.VERSION.SDK_INT >= 33 ? i.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class) : i.getParcelableExtra(Intent.EXTRA_INTENT);
    }
}
