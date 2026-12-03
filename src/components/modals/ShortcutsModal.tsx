import React from 'react';
import {
  Box,
  Flex,
  Grid,
  HStack,
  Kbd,
  Modal,
  Text,
  VStack,
} from '@yamada-ui/react';
import { Keyboard, MousePointerClick } from 'lucide-react';
import { useUiStore } from '../../store/uiStore';

const KEY_ITEMS = [
  { keys: ['↑', '↓', '←', '→'], desc: 'フォーカスセルを移動' },
  { keys: ['Enter', 'F2'], desc: 'インライン編集開始（確定時 Enter で下行へ移動）' },
  { keys: ['Tab', 'Shift+Tab'], desc: '右 / 左のセルへ移動' },
  { keys: ['Ctrl', 'Enter'], desc: '選択行の直下に新しいタスクを追加' },
  { keys: ['Ctrl', 'C / V'], desc: '選択タスクを TSV コピー / Excel 等から一括貼付' },
  { keys: ['Alt', '→ / ←'], desc: 'タスクをインデント（子化） / アウトデント' },
  { keys: ['Space'], desc: '親タスクの折りたたみ / 展開を切替' },
  { keys: ['Ctrl', 'Z / Y'], desc: '元に戻す (Undo) / やり直す (Redo)' },
  { keys: ['Ctrl', 'D'], desc: '選択タスクを複製' },
  { keys: ['Delete'], desc: '選択タスクを削除（トーストから即復元可）' },
  { keys: ['T'], desc: 'タイムラインを「今日」の位置へスクロール' },
  { keys: ['Esc'], desc: '編集キャンセル / ドロワー・モーダルを閉じる' },
];

const MOUSE_ITEMS = [
  { action: 'バー中央をドラッグ', desc: '日程を移動（複数選択時は一括移動）' },
  { action: 'バーの左右端をドラッグ', desc: '開始日 / 終了日をリサイズ' },
  { action: 'バー下部の◆ハンドルをドラッグ', desc: '進捗率を 0〜100% 調整（Shiftで1%刻み）' },
  { action: 'バー左右の●から他タスクへドラッグ', desc: '依存関係矢印 (FS/SS/FF/SF) を視覚接続' },
  { action: '依存関係矢印をクリック', desc: '接続タイプ・ラグ日数の編集 / 削除' },
  { action: '左端のグリップをドラッグ', desc: '行の並び替え＆階層ネスト（上・中・下）' },
  { action: '列ヘッダー境界をドラッグ / 右端アイコン', desc: '列幅リサイズ＆表示列（実績日/カスタム列）切替' },
  { action: 'バーをダブルクリック', desc: '右サイド詳細パネル（予実・カスタム項目・依存管理）を開く' },
  { action: 'Ctrl + マウスホイール', desc: '日 / 週 / 月 / 四半期のズームを切替' },
];

export const ShortcutsModal: React.FC = () => {
  const activeModal = useUiStore((s) => s.activeModal);
  const setActiveModal = useUiStore((s) => s.setActiveModal);

  return (
    <Modal.Root
      open={activeModal === 'shortcuts'}
      onClose={() => setActiveModal('none')}
      size="2xl"
      autoFocus={false}
    >
      <Modal.Content maxH="90dvh">
        <Modal.Header borderBottomWidth="1px" borderColor="border">
          <Modal.Title fontSize="sm">操作ガイド & ショートカット一覧</Modal.Title>
        </Modal.Header>

        <Modal.Body py="4" overflowY="auto">
          <Grid
            templateColumns={{ base: '1fr', md: 'repeat(2, 1fr)' }}
            gap="6"
            fontSize="xs"
          >
            <Box>
              <HStack gap="1.5" fontWeight="bold" mb="3">
                <Keyboard size={16} color="#4f46e5" />
                <Text>キーボード操作</Text>
              </HStack>
              <VStack gap="2" align="stretch">
                {KEY_ITEMS.map((item) => (
                  <Flex
                    key={item.desc}
                    align="center"
                    justify="space-between"
                    gap="2"
                    py="1"
                    borderBottomWidth="1px"
                    borderColor="border.subtle"
                  >
                    <Text color="fg.emphasized">{item.desc}</Text>
                    <HStack gap="1" flexShrink={0}>
                      {item.keys.map((k) => (
                        <Kbd key={k} size="sm">
                          {k}
                        </Kbd>
                      ))}
                    </HStack>
                  </Flex>
                ))}
              </VStack>
            </Box>

            <Box>
              <HStack gap="1.5" fontWeight="bold" mb="3">
                <MousePointerClick size={16} color="#10b981" />
                <Text>タイムライン & テーブル操作</Text>
              </HStack>
              <VStack gap="2.5" align="stretch">
                {MOUSE_ITEMS.map((item) => (
                  <Box
                    key={item.action}
                    pb="2"
                    borderBottomWidth="1px"
                    borderColor="border.subtle"
                  >
                    <Text fontWeight="semibold">{item.action}</Text>
                    <Text color="fg.muted" mt="0.5">
                      {item.desc}
                    </Text>
                  </Box>
                ))}
              </VStack>
            </Box>
          </Grid>
        </Modal.Body>
      </Modal.Content>
    </Modal.Root>
  );
};
