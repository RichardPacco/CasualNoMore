import { createNativeStackNavigator } from "@react-navigation/native-stack";
import Friends from "@/src/screens/Friends";
import CommonGames from "@/src/screens/CommonGames";
import RaCommonGames from "@/src/screens/RaCommonGames";
import GameScreen from "@/src/screens/GameScreen";
import RaAchievementComments from "@/src/screens/RaAchievementComments";

const Stack = createNativeStackNavigator();

/**
 * Stack de amigos, sem header: Friends, as telas de jogos do amigo (Steam e RA)
 * e, ao tocar num jogo, a tela do jogo e os comentários das conquistas.
 */
export default function FriendsStack() {
    return (
        <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Friends" component={Friends} />
            <Stack.Screen name="CommonGames" component={CommonGames} />
            <Stack.Screen name="RaCommonGames" component={RaCommonGames} />
            <Stack.Screen name="GameScreen" component={GameScreen} />
            <Stack.Screen name="RaAchievementComments" component={RaAchievementComments} />
        </Stack.Navigator>
    );
}
