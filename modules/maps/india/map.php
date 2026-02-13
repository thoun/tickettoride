<?php

use Bga\Games\TicketToRideEurope\Objects\Map;

require_once(__DIR__.'/destinations.php');

class IndiaMap extends Map {
    public function __construct(array $cities, array $routes, array $settings) {
        parent::__construct($cities, $routes, getAllDestinations(), settings: $settings);

        $this->rulesDifferences = [
            clienttranslate('You can only play 4 players maximum. Double routes are only available at 4 players.'),
            clienttranslate('Ferries: To claim a Ferry route, a player must play a Locomotive card for each Locomotive symbol on the route.'),
            clienttranslate('Grand Tour bonus (Mandala): Any Ticket whose 2 Destination Cities are linked via at least 2 distinct continuous paths of its owner’s plastic trains qualifies for a Grand Tour bonus.'),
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
}

function getMap(array $cities, array $routes, array $settings): Map {
    return new IndiaMap($cities, $routes, $settings);
}

?>
