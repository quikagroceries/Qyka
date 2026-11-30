import { useEffect } from 'react';
import { Image, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { LOGO } from '@/components/Logo';
import SlideIn from '@/components/splash/SlideIn';
import Wordmark from '@/components/splash/Wordmark';
import { QYKA } from '@/components/splash/wordmarks';

const INK = '#1A1A1A';
const { icon: ICON, gap: GAP, qykaW: QYKA_W, wordGap: WORD_GAP } = LOGO;

/** The icon springs in centered, then slides left as "Qyka" and "Hub" slide in from the right. Qyka Hub's own lockup: the
 * Qyka app has "Groceries" where this has "Hub". */
export default function Lockup() {
  const logo = useSharedValue(0);
  const shift = useSharedValue(1);
  // How far the icon starts right of its resting place, so it starts dead centre: half of the gap plus the words' width.
  // The words are measured (not a fixed slot), so the finished lockup is centred too. Starts from the Qyka wordmark's width.
  const half = useSharedValue((GAP + QYKA_W) / 2);

  useEffect(() => {
    logo.value = withSequence(withTiming(0, { duration: 0 }), withSpring(1, { damping: 11, stiffness: 120 }));
    shift.value = withDelay(750, withTiming(0, { duration: 700, easing: Easing.inOut(Easing.cubic) }));
  }, [logo, shift]);

  const shiftStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shift.value * half.value }] }));
  const logoStyle = useAnimatedStyle(() => ({ opacity: logo.value, transform: [{ scale: 0.55 + 0.45 * logo.value }, { rotate: `${(1 - logo.value) * -12}deg` }] }));

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: GAP }}>
      <Animated.View style={shiftStyle}>
        <Animated.View style={logoStyle}>
          <Image source={require('../../../assets/images/splash-icon.png')} resizeMode="contain" style={{ width: ICON, height: ICON }} />
        </Animated.View>
      </Animated.View>

      <View style={{ alignItems: 'flex-start', gap: WORD_GAP }} onLayout={(e) => (half.value = (GAP + e.nativeEvent.layout.width) / 2)}>
        <SlideIn delay={800}>
          <Wordmark mark={QYKA} color={INK} width={QYKA_W} />
        </SlideIn>
        <SlideIn delay={1100}>
          <Text style={{ fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 40, lineHeight: 42, letterSpacing: -1, color: INK }}>Hub</Text>
        </SlideIn>
      </View>
    </View>
  );
}
