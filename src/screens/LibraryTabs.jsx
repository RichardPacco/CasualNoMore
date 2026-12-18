import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { LibraryCountProvider } from "@/src/context/LibraryCountContext";
import GameList from "@/src/screens/GameList";
import RaWantToPlay from "@/src/screens/RaWantToPlay";
import { COLORS } from "@/src/theme/colors";

const Tab = createBottomTabNavigator();

/**
 * As duas listas de jogos: biblioteca e "Quero jogar" (RA). São abas para
 * continuarem montadas: trocar de uma para a outra é imediato e mantém
 * rolagem, busca e filtros. Quem desenha as abas é o LibraryTopBar, dentro de
 * cada tela; o voltar do Android leva de "Quero jogar" para a biblioteca.
 */
export default function LibraryTabs() {
    return (
        <LibraryCountProvider>
            <Tab.Navigator
                tabBar={() => null}
                backBehavior="firstRoute"
                screenOptions={{ headerShown: false, lazy: true, animation: "none", sceneStyle: { backgroundColor: COLORS.bg } }}
            >
                <Tab.Screen name="GameList" component={GameList} />
                <Tab.Screen name="RaWantToPlay" component={RaWantToPlay} />
            </Tab.Navigator>
        </LibraryCountProvider>
    );
}
