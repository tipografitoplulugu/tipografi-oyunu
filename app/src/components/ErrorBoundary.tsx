import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uygulama render hatası yakalandı:', error, info);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          style={{
            minHeight: '100dvh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 14,
            padding: 24,
            background: '#eeefe9',
            color: '#252620',
            textAlign: 'center',
          }}
        >
          <h1 style={{ fontSize: 22, margin: 0 }}>Bir şeyler ters gitti</h1>
          <p style={{ fontSize: 13, lineHeight: 1.5, maxWidth: 320, margin: 0, color: '#52544b' }}>
            Beklenmeyen bir hata oluştu. Kayıtlı ilerlemen cihazında güvende; sayfayı yenileyerek
            devam edebilirsin.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              minHeight: 44,
              padding: '10px 20px',
              borderRadius: 14,
              background: '#252620',
              color: '#f5f4ef',
              fontSize: 13,
              fontWeight: 600,
              border: 0,
              cursor: 'pointer',
            }}
          >
            Uygulamayı yenile
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
