<?php

use Bga\Games\TicketToRideEurope\Game;
use Bga\Games\TicketToRideEurope\Objects\Map;

require_once(__DIR__.'/destinations.php');

class ItalyMap extends Map {
    public function __construct(array $cities, array $routes, array $settings) {
        parent::__construct($cities, $routes, getAllDestinations(), settings: $settings);

        $this->rulesDifferences = [
            clienttranslate('Game start: Deal 5 tickets and keep at least 3.'),
            clienttranslate('A player can draw a Ferry card as a turn action. They cannot have more than 2 Ferry cards in hand.'),
            clienttranslate('To claim a space with a Wave Symbol, player must use a Locomotive card or a Ferry card. A Ferry card can be used for up to 2 spaces with a Wave Symbol whereas Locomotive cards are only ever worth one space each. Ferry Cards cannot be used on regular Routes or on Ferry Route spaces without a Wave Symbol.'),
            clienttranslate('Regions bonus: player count the number of Regions that they connected together and scores points according to the chart. If a player has two (or more) distinct networks, these networks are scored separately. The 3 special Regions (Sardegna, Sicilia and Puglia) count as 2 Regions instead of one toward the bonus if all their cities are part of the same network.'),
            clienttranslate('There is no longest path bonus and no Globetrotter bonus.'),
        ];
    }
    
    function getPlayerMapSpecificData(Game $game, int $playerId): array {
        return [
            'regionsCount' => $this->getRegionsCount($game, $playerId),
            'ferryCards' => $game->bga->globals->get("FERRY_CARD_{$playerId}", 0),
        ];
    }

    /**
     * List the destination tickets that will be used for the game.
     */
    function getDestinationToGenerate(int $expansionValue): array {
        $destinations = [];

        $base = getBaseDestinations();
        foreach($base as $typeArg => $destination) {
            $destinations[] = [ 'type' => 1, 'type_arg' => $typeArg, 'nbr' => 1];
        }

        return [
            'deck' => $destinations
        ];
    }
    
    function setup(Game $game): void {
        foreach ($game->getPlayersIds() as $playerId) {
            $game->bga->globals->set("FERRY_CARD_{$playerId}", 0);
        }
    }
}

function getMap(array $cities, array $routes, array $settings): Map {
    return new ItalyMap($cities, $routes, $settings);
}

?>
