import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'login';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleAction = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleAction}
        className={
          variant === 'header'
            ? 'inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#10B981]/55 bg-[#1D2220] px-3 text-xs font-semibold text-[#F8FAF9] transition hover:bg-[#262B29] hover:border-[#10B981] whitespace-nowrap shrink-0 cursor-pointer'
            : 'inline-flex items-center justify-center gap-2 rounded-lg border border-[#E2E7E4] dark:border-[#282E2B] bg-white dark:bg-[#1D2220] px-4 py-2.5 text-sm font-medium text-[#161918] dark:text-[#F8FAF9] transition hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] whitespace-nowrap shrink-0 cursor-pointer'
        }
      >
        {isInstallable ? (
          <Download className="h-3.5 w-3.5 text-[#10B981]" />
        ) : (
          <Smartphone className="h-3.5 w-3.5 text-[#10B981]" />
        )}
        <span>{isIOS ? 'Instalar no iPhone' : 'Instalar App'}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E7E4] dark:border-[#282E2B] bg-white dark:bg-[#1D2220] p-6 text-[#161918] dark:text-[#F8FAF9] shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-[#161918] dark:text-[#F8FAF9]">
                  Instalar Fabik Premium no Celular
                </h3>
                <p className="mt-1 text-sm text-[#5C6561] dark:text-[#9CA6A1]">
                  Tenha acesso rápido em tela cheia direto da sua tela inicial.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1.5 text-[#747E7A] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
                aria-label="Fechar instruções"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {isIOS ? (
              <div className="mt-4 space-y-3 rounded-lg border border-[#E2E7E4] dark:border-[#282E2B] bg-[#F8FAF9] dark:bg-[#262B29] p-4 text-sm text-[#232826] dark:text-[#D5DDD9]">
                <p className="font-semibold text-[#047857] dark:text-[#10B981]">No iPhone / iPad (Safari):</p>
                <ol className="list-decimal space-y-2 pl-5">
                  <li>
                    Toque no botão{' '}
                    <span className="inline-flex items-center gap-1 font-semibold text-[#161918] dark:text-[#F8FAF9]">
                      <Share className="h-3.5 w-3.5 text-[#059669] dark:text-[#10B981]" /> Compartilhar
                    </span>{' '}
                    na barra inferior do Safari.
                  </li>
                  <li>
                    Role as opções e toque em <strong>Adicionar à Tela de Início</strong>.
                  </li>
                  <li>
                    Confirme tocando em <strong>Adicionar</strong> no canto superior direito.
                  </li>
                </ol>
              </div>
            ) : (
              <div className="mt-4 space-y-3 rounded-lg border border-[#E2E7E4] dark:border-[#282E2B] bg-[#F8FAF9] dark:bg-[#262B29] p-4 text-sm text-[#232826] dark:text-[#D5DDD9]">
                <p className="font-semibold text-[#047857] dark:text-[#10B981]">No Android (Chrome) ou Desktop:</p>
                <ol className="list-decimal space-y-2 pl-5">
                  <li>
                    Abra o menu do navegador (ícone de 3 pontos no canto superior direito).
                  </li>
                  <li>
                    Selecione <strong>Instalar aplicativo</strong> ou{' '}
                    <strong>Adicionar à tela inicial</strong>.
                  </li>
                  <li>
                    Confirme para criar o atalho oficial da Fabik Premium.
                  </li>
                </ol>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-lg bg-[#10B981] hover:bg-[#059669] py-2.5 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] transition cursor-pointer"
            >
              Entendi
            </button>
          </div>
        </div>
      )}
    </>
  );
};
