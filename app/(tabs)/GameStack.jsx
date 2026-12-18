import { createNativeStackNavigator } from "@react-navigation/native-stack";
import GameScreen from "@/src/screens/GameScreen";
import LibraryTabs from "@/src/screens/LibraryTabs";
import RaAchievementComments from "@/src/screens/RaAchievementComments";

const Stack = createNativeStackNavigator();

/** Stack de jogos, sem header: as listas (LibraryTabs), o jogo e os comentários. */
export default function GameStack() {
    return (
        <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="LibraryTabs" component={LibraryTabs} />
            <Stack.Screen name="GameScreen" component={GameScreen} />
            <Stack.Screen name="RaAchievementComments" component={RaAchievementComments} />
        </Stack.Navigator>
    );
}
