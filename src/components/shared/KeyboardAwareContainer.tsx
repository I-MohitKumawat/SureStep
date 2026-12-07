import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function useKeyboardState() {
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      const h = e?.endCoordinates?.height ?? 0;
      setKeyboardHeight(h > 0 ? h : 1);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  return {
    keyboardOpen: keyboardHeight > 0,
    keyboardHeight,
  };
}

/**
 * Tracks a ScrollView offset & ensures any currently focused TextInput
 * scrolls comfortably into view whenever the keyboard opens or changes height.
 */
export function useKeyboardScrollIntoView(externalRef?: React.RefObject<ScrollView | null>) {
  const internalRef = useRef<ScrollView | null>(null);
  const scrollRef = externalRef ?? internalRef;
  const scrollYRef = useRef(0);

  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollYRef.current = e.nativeEvent.contentOffset.y;
  }, []);

  const scrollFocusedIntoView = useCallback(() => {
    const sv = scrollRef.current as any;
    const currentlyFocused = (TextInput as any)?.State?.currentlyFocusedInput?.();
    if (!sv || !currentlyFocused) return;
    if (typeof sv.measureInWindow !== 'function' || typeof currentlyFocused.measureInWindow !== 'function') {
      return;
    }

    sv.measureInWindow((_sx: number, sy: number, _sw: number, sh: number) => {
      if (!sh || sh <= 0) return;
      currentlyFocused.measureInWindow((_fx: number, fy: number, _fw: number, fh: number) => {
        const bottomEdge = fy + fh;
        const visibleBottom = sy + sh - 20;
        const visibleTop = sy + 16;

        if (bottomEdge > visibleBottom) {
          const delta = bottomEdge - visibleBottom;
          sv.scrollTo?.({ y: Math.max(0, scrollYRef.current + delta), animated: true });
        } else if (fy < visibleTop) {
          const delta = visibleTop - fy;
          sv.scrollTo?.({ y: Math.max(0, scrollYRef.current - delta), animated: true });
        }
      });
    });
  }, [scrollRef]);

  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidShow', () => {
      setTimeout(scrollFocusedIntoView, 90);
    });
    return () => sub.remove();
  }, [scrollFocusedIntoView]);

  return {
    scrollRef,
    onScroll,
    scrollEventThrottle: 16 as const,
    scrollFocusedIntoView,
  };
}

interface KeyboardAwareModalContainerProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  className?: string;
}

/**
 * Reliable keyboard avoidance inside React Native `<Modal>` Dialog windows
 * across both iOS (KeyboardAvoidingView padding) and Android (explicit keyboardHeight padding,
 * since MainActivity `adjustResize` does not resize separate Dialog windows).
 */
export const KeyboardAwareModalContainer: React.FC<KeyboardAwareModalContainerProps> = ({
  children,
  style,
  className,
}) => {
  const { keyboardHeight } = useKeyboardState();

  if (Platform.OS === 'ios') {
    return (
      <KeyboardAvoidingView behavior="padding" className={className} style={[{ flex: 1 }, style]}>
        {children}
      </KeyboardAvoidingView>
    );
  }

  return (
    <View
      className={className}
      style={[{ flex: 1, paddingBottom: keyboardHeight > 0 ? keyboardHeight : 0 }, style]}
    >
      {children}
    </View>
  );
};

interface KeyboardAwareScreenContainerProps {
  children: React.ReactNode;
  applyBottomSafeArea?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Screen-level keyboard avoidance that avoids duplicate bottom safe-area + KAV padding
 * by suppressing the bottom safe-area inset while the software keyboard is open.
 */
export const KeyboardAwareScreenContainer: React.FC<KeyboardAwareScreenContainerProps> = ({
  children,
  applyBottomSafeArea = true,
  style,
}) => {
  const insets = useSafeAreaInsets();
  const { keyboardOpen } = useKeyboardState();
  const bottomPad = applyBottomSafeArea && !keyboardOpen ? insets.bottom : 0;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[{ flex: 1, paddingBottom: bottomPad }, style]}
    >
      {children}
    </KeyboardAvoidingView>
  );
};
