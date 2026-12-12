import { useEffect, useState } from 'react';
import Icon from '@/components/ui/Icon';
import { STRIPE_PORTAL_LOGIN_URL } from '@/lib/constants';
import { openCustomerPortal } from '@/lib/payments/customer-portal';
import { showNotification } from '@/lib/notifications';

type Vista = 'acceso' | 'abriendo' | 'vueltaDelPortal';

const ManageSubscription = () => {
  const [vista, setVista] = useState<Vista>('acceso');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);

    if (params.get('portal') === 'return') {
      setVista('vueltaDelPortal');
      return;
    }

    const token = params.get('token');
    if (!token) return;

    // El enlace solo sirve una vez: se quita de la barra de direcciones para que
    // no acabe en el historial ni en una captura compartida.
    window.history.replaceState({}, '', window.location.pathname);
    setVista('abriendo');

    openCustomerPortal({ token }).catch((error: Error) => {
      showNotification(error.message || 'No se pudo abrir el portal de gestión.', 'error');
      setVista('acceso');
    });
  }, []);

  return (
    <div className="checkout-status checkout-status-manage">
      <Icon name="shield-halved" />

      <h1>Gestionar tu mantenimiento</h1>

      {vista === 'vueltaDelPortal' && (
        <p className="checkout-manage-return">
          Has vuelto desde el portal de Stripe. Si cancelaste la suscripción, seguirá activa hasta
          fin de periodo facturado.
        </p>
      )}

      {vista === 'abriendo' && (
        <p className="checkout-manage-return">
          <Icon name="spinner" spin />
          <span> Abriendo el portal seguro de Stripe...</span>
        </p>
      )}

      {vista === 'acceso' && (
        <>
          <p>
            Entra en el portal seguro de Stripe para cancelar, cambiar la tarjeta o ver tus
            facturas. Escribe allí el email con el que contrataste el mantenimiento y Stripe te
            enviará un enlace de acceso.
          </p>

          <a href={STRIPE_PORTAL_LOGIN_URL} className="btn btn-primary btn-full">
            <Icon name="shield-halved" />
            <span>Entrar en el portal de Stripe</span>
          </a>

          <p className="checkout-manage-note">
            El mantenimiento mensual solo admite tarjeta. Bizum está disponible en los proyectos de
            pago único.
          </p>
        </>
      )}

      <a href="/#servicios" className="btn btn-secondary checkout-manage-back">
        Volver a servicios
      </a>
    </div>
  );
};

export default ManageSubscription;
