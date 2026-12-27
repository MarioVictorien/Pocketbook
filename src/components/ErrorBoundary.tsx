import { Component, type ReactNode } from 'react';

type ErrorBoundaryState = { hasFailed: boolean };

export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { hasFailed: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasFailed: true };
  }

  override render(): ReactNode {
    if (!this.state.hasFailed) {
      return this.props.children;
    }
    return (
      <main className="mx-auto max-w-md p-8 text-center">
        <h1 className="text-xl font-bold">Pocketbook n’a pas pu s’afficher</h1>
        <p className="mt-2 text-sm text-muted">
          Vos données sont intactes. Si le problème persiste, vérifiez que le navigateur autorise le
          stockage local (il est bloqué dans certaines fenêtres privées).
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-5 min-h-11 rounded-xl bg-accent px-5 font-semibold text-on-accent"
        >
          Recharger
        </button>
      </main>
    );
  }
}
