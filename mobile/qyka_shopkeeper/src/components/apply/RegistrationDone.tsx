import { ScrollView, View } from 'react-native';
import { Image } from '@/components/Image';
import Animated, { FadeInDown } from 'react-native-reanimated';

import OrderBackdrop from '@/components/customer/OrderBackdrop';
import { Text } from '@/components/Text';
import { Button, Float, SafeAreaView } from '@/components/ui';

/** The thank-you page after the hub registration: what happens next. */
export default function RegistrationDone({ name, market, onExit }: { name: string; market: string; onExit: () => void }) {
  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['top', 'bottom']}>
      <OrderBackdrop />
      <ScrollView contentContainerClassName="gap-5 px-5 pb-12 pt-6" showsVerticalScrollIndicator={false}>
        <View className="items-center gap-2">
          <Animated.View entering={FadeInDown.duration(500)}>
            <Float>
              <Image source={require('../../../assets/illustrations/handshake.webp')} resizeMode="contain" style={{ width: 190, height: 140 }} />
            </Float>
          </Animated.View>
          <Animated.View entering={FadeInDown.delay(100).duration(500)} className="items-center gap-2">
            <Text className="text-center text-[30px] font-extrabold leading-[36px] tracking-tight text-ink">
              Thank you,{'\n'}
              <Text className="text-[30px] font-extrabold leading-[36px] tracking-tight text-brand-orange-dark">{name}</Text>
            </Text>
            <Text className="max-w-[310px] text-center text-base leading-6 text-muted">We&apos;ve received your registration. Here&apos;s what happens next.</Text>
          </Animated.View>
        </View>

        <Animated.View entering={FadeInDown.delay(150).duration(450)} className="gap-3 rounded-3xl border border-line bg-surface p-5 ios:shadow-sm">
          {[
            ['1', 'We check your documents', 'Your ID, address proof, selfie and stall photos are reviewed.'],
            ['2', 'We call your guarantors', 'The Qyka team phones both of them to confirm their details and consent. You don’t need to do anything.'],
            ['3', 'We may visit your stall', `Someone from Qyka may come by your stall in ${market} to see where orders would be kept.`],
            ['4', 'You set up your hub', 'Once you’re approved we’ll send you a WhatsApp message. Open this app, finish a short setup, and your hub starts taking orders.'],
          ].map(([n, t, d]) => (
            <View key={n} className="flex-row items-start gap-3">
              <View className="h-7 w-7 items-center justify-center rounded-full bg-brand-orange/20">
                <Text className="text-xs font-extrabold text-brand-orange-dark">{n}</Text>
              </View>
              <View className="flex-1">
                <Text className="text-sm font-bold text-ink">{t}</Text>
                <Text className="text-xs leading-4 text-muted">{d}</Text>
              </View>
            </View>
          ))}
        </Animated.View>

        <Button label="Done" variant="neutral" onPress={onExit} />
      </ScrollView>
    </SafeAreaView>
  );
}
