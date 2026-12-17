import { createNativeStackNavigator } from "@react-navigation/native-stack";
import Settings from "@/src/screens/Settings";

const Stack = createNativeStackNavigator();

/** Stack das configurações: define a tela Settings sem header. */
export default function SettingsStack() {
    return (
        <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Settings" component={Settings} />
        </Stack.Navigator>
    );
}
