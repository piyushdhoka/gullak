// Receipt scanning UI.
//   ReceiptScan         the panel at the top of "Add a payment": Take photo / From gallery, progress while the
//                       bill is read on the phone, then what was filled in. Nothing is saved here; the person
//                       checks and taps Save.
//   ReceiptSourceSheet  the "Take photo / Choose from gallery" sheet behind the camera button on home.
//
// Two explicit choices because phones differ: iPhone shows its own camera-or-library menu, but Android goes
// straight to the gallery without a camera hint, and straight to the camera with one.

import { parseReceipt, type ReceiptGuess } from '@gullak/core/receipt.ts';
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { canScanReceipts, pickReceiptPhoto, readReceiptText, type ReceiptPhoto, type ScanProgress } from '@/lib/receipt-ocr';
import { Button } from '@/ui/controls';
import { Glyph, type GlyphName } from '@/ui/glyphs';
import { Sticker } from '@/ui/sticker';
import { Text } from '@/ui/text';
import { useColors } from '@/ui/theme';

export type ReceiptSource = 'camera' | 'gallery';

type State =
  | { phase: 'idle' }
  | { phase: 'reading'; progress: ScanProgress }
  | { phase: 'done'; guess: ReceiptGuess }
  | { phase: 'failed'; message: string };

export function ReceiptScan({ initialFile, onGuess }: { initialFile?: ReceiptPhoto | null; onGuess: (g: ReceiptGuess) => void }) {
  const c = useColors();
  const [state, setState] = useState<State>({ phase: 'idle' });
  const started = useRef(false);
  const alive = useRef(true);

  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  const read = async (file: ReceiptPhoto) => {
    setState({ phase: 'reading', progress: { stage: 'loading', progress: 0 } });
    try {
      const text = await readReceiptText(file, (progress) => alive.current && setState({ phase: 'reading', progress }));
      if (!alive.current) return;
      const guess = parseReceipt(text);
      if (guess.amount === null && !guess.merchant && !guess.date) {
        setState({ phase: 'failed', message: 'Couldn’t find anything on that receipt. Try a flat, well-lit photo of the whole bill.' });
        return;
      }
      onGuess(guess);
      setState({ phase: 'done', guess });
    } catch (e) {
      if (alive.current) setState({ phase: 'failed', message: (e as Error).message || 'Couldn’t read that photo.' });
    }
  };

  // Opened from the camera button on home: the photo is already taken or chosen.
  useEffect(() => {
    if (initialFile && !started.current) {
      started.current = true;
      read(initialFile);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFile]);

  // Opens the picker straight from the tap (browsers only allow it from one).
  const pick = (source: ReceiptSource) => {
    pickReceiptPhoto({ camera: source === 'camera' })
      .then((file) => file && read(file))
      .catch((e) => setState({ phase: 'failed', message: (e as Error).message }));
  };

  if (!canScanReceipts) return null;

  if (state.phase === 'reading') {
    const { stage, progress } = state.progress;
    // Loading the engine is the first third of the bar, reading the rest.
    const pct = Math.round((stage === 'loading' ? progress * 0.3 : 0.3 + progress * 0.7) * 100);
    return (
      <View style={[styles.box, { backgroundColor: c.fillTertiary, borderColor: c.separator }]} accessibilityLiveRegion="polite">
        <Text variant="subheadline" weight="600">
          {stage === 'loading' ? 'Getting the scanner ready…' : 'Reading your receipt…'}
        </Text>
        <View style={[styles.track, { backgroundColor: c.separator }]}>
          <View style={[styles.fill, { width: `${Math.max(4, pct)}%`, backgroundColor: c.tint }]} />
        </View>
        <Text variant="caption1" color="secondaryLabel">
          {stage === 'loading' ? 'The first scan downloads the scanner once. ' : ''}The photo stays on your phone.
        </Text>
      </View>
    );
  }

  if (state.phase === 'done' || state.phase === 'failed') {
    const missing =
      state.phase === 'done'
        ? [
            state.guess.amount === null ? 'the total' : null,
            !state.guess.date ? 'the date' : null,
            !state.guess.merchant ? 'the shop name' : null,
          ].filter(Boolean)
        : [];
    return (
      <View
        style={[styles.box, { backgroundColor: state.phase === 'done' ? `${c.tint}14` : c.fillTertiary, borderColor: c.separator }]}
        accessibilityLiveRegion="polite">
        {state.phase === 'done' ? (
          <>
            <Text variant="subheadline" weight="600">
              Filled in from your receipt. Check it before saving.
            </Text>
            {missing.length ? (
              <Text variant="footnote" color="secondaryLabel">
                Couldn’t find {missing.join(', ').replace(/, ([^,]*)$/, ' or $1')}. Fill {missing.length > 1 ? 'them' : 'it'} in below.
              </Text>
            ) : null}
            {state.guess.amount !== null && !state.guess.amountSure ? (
              <Text variant="footnote" color="secondaryLabel">
                The total wasn’t labelled clearly, so double-check the amount.
              </Text>
            ) : null}
          </>
        ) : (
          <Text variant="subheadline" weight="600">
            {state.message}
          </Text>
        )}
        <View style={styles.row}>
          <Button title="Take photo" kind="gray" size="small" onPress={() => pick('camera')} style={styles.flex} />
          <Button title="Scan another" kind="gray" size="small" onPress={() => pick('gallery')} style={styles.flex} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.row}>
      <SourceTile icon="camera" label="Take photo" hint="Scan a receipt" onPress={() => pick('camera')} inRow />
      <SourceTile icon="photos" label="From gallery" hint="Saved photo" onPress={() => pick('gallery')} inRow />
    </View>
  );
}

/** `inRow`: shares a row with another tile. In the stacked sheet it must not flex, or the column collapses on Android. */
function SourceTile({ icon, label, hint, onPress, inRow = false }: { icon: GlyphName; label: string; hint: string; onPress: () => void; inRow?: boolean }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}. ${hint}`} style={inRow ? styles.flex : undefined}>
      {({ pressed }) => (
        <Sticker color={c.card} radius={14} pressed={pressed} style={styles.tile}>
          <Glyph name={icon} size={22} color={c.tint} />
          <View style={styles.flex}>
            <Text variant="subheadline" weight="700" numberOfLines={1}>
              {label}
            </Text>
            <Text variant="caption1" color="secondaryLabel" numberOfLines={1}>
              {hint}
            </Text>
          </View>
        </Sticker>
      )}
    </Pressable>
  );
}

/**
 * Bottom sheet: "Take photo" or "Choose from gallery". `onPick` runs inside the tap, so it can open the
 * camera or gallery straight away.
 */
export function ReceiptSourceSheet({ visible, onPick, onClose }: { visible: boolean; onPick: (source: ReceiptSource) => void; onClose: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(20, 12, 9, 0.6)' }]} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.sheetWrap} pointerEvents="box-none">
        <View
          style={[styles.sheet, { backgroundColor: c.groupedBackground, borderColor: c.separator, paddingBottom: insets.bottom + 14 }]}
          accessibilityViewIsModal>
          <Text variant="headline" weight="700" align="center" accessibilityRole="header">
            Scan a receipt
          </Text>
          <Text variant="footnote" color="secondaryLabel" align="center">
            Gullak reads the total, shop and date. The photo stays on your phone.
          </Text>
          <View style={styles.sheetOptions}>
            <SourceTile icon="camera" label="Take photo" hint="Use the camera" onPress={() => onPick('camera')} />
            <SourceTile icon="photos" label="Choose from gallery" hint="Pick a saved photo" onPress={() => onPick('gallery')} />
          </View>
          <Button title="Cancel" kind="gray" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  flex: { flex: 1, minWidth: 0 },
  box: { borderRadius: 12, borderWidth: 1.5, padding: 12, gap: 8 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  tile: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12, minHeight: 56 },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1.5, borderBottomWidth: 0, padding: 18, gap: 10, width: '100%', maxWidth: 560, alignSelf: 'center' },
  sheetOptions: { gap: 10, marginTop: 4, marginBottom: 2 },
});
