import { Stack } from 'expo-router';

// The member's side of the app: the tabs (Home, Inventory) at the bottom of the
// stack, and full screens like "Cook & meal times" pushed on top of them with
// a back button.
export default function AppLayout() {
  return (
    <Stack>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen
        name="cook-times"
        options={{ title: 'Cook & meal times', headerBackTitle: 'Home' }}
      />
      <Stack.Screen
        name="inventory-add"
        options={{ title: 'Add items', headerBackTitle: 'Inventory' }}
      />
      {/* DEMO (branch demo-ml): tiered cart, see lib/cart.ts */}
      <Stack.Screen name="cart" options={{ title: 'Shopping cart', headerBackTitle: 'Back' }} />
      {/* DEMO (branch demo-ml): photo scan, see lib/scan.ts */}
      <Stack.Screen name="scan" options={{ title: 'Scan an item', headerBackTitle: 'Back' }} />
    </Stack>
  );
}
