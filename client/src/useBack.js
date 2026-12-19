import { useEffect } from 'react';

// En el celular, el botón "atrás" (o el gesto) cierra el detalle abierto en vez de salir de la app.
export function useBackToClose(open, close) {
  useEffect(() => {
    if (!open) return undefined;
    history.pushState({ laburoDetalle: true }, '');
    const onPop = () => close();
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      // Si se cerró con el botón "Volver" (no con atrás), sacamos la entrada que agregamos.
      if (history.state?.laburoDetalle) history.back();
    };
  }, [open, close]);
}
