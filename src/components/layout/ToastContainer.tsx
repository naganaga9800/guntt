import React from 'react';
import { Button, HStack, IconButton, Text, VStack } from '@yamada-ui/react';
import { AlertCircle, CheckCircle2, Info, Undo2, X } from 'lucide-react';
import { useUiStore } from '../../store/uiStore';
import { useProjectStore } from '../../store/projectStore';

export const ToastContainer: React.FC = () => {
  const toasts = useUiStore((s) => s.toasts);
  const dismissToast = useUiStore((s) => s.dismissToast);
  const undo = useProjectStore((s) => s.undo);

  if (toasts.length === 0) return null;

  return (
    <VStack
      position="fixed"
      bottom={{ base: '16', md: '10' }}
      right={{ base: '3', md: '4' }}
      zIndex={80}
      gap="2"
      maxW={{ base: 'calc(100vw - 24px)', sm: '380px' }}
      align="stretch"
    >
      {toasts.map((toast) => (
        <HStack
          key={toast.id}
          gap="2.5"
          px="3.5"
          py="2.5"
          rounded="xl"
          bg="bg.contrast"
          color="fg.contrast"
          shadow="xl"
          borderWidth="1px"
          borderColor="border.emphasized"
          fontSize="xs"
        >
          {toast.type === 'success' ? (
            <CheckCircle2 size={16} color="#34d399" style={{ flexShrink: 0 }} />
          ) : toast.type === 'error' || toast.type === 'warning' ? (
            <AlertCircle
              size={16}
              color={toast.type === 'error' ? '#fb7185' : '#fbbf24'}
              style={{ flexShrink: 0 }}
            />
          ) : (
            <Info size={16} color="#818cf8" style={{ flexShrink: 0 }} />
          )}

          <Text flex="1" lineHeight="snug">
            {toast.message}
          </Text>

          {toast.canUndo && (
            <Button
              size="xs"
              variant="subtle"
              colorScheme="indigo"
              flexShrink={0}
              startIcon={<Undo2 size={12} />}
              onClick={() => {
                undo();
                dismissToast(toast.id);
              }}
            >
              元に戻す
            </Button>
          )}

          <IconButton
            size="xs"
            variant="ghost"
            color="fg.contrast"
            aria-label="通知を閉じる"
            icon={<X size={14} />}
            onClick={() => dismissToast(toast.id)}
          />
        </HStack>
      ))}
    </VStack>
  );
};
