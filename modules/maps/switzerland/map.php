<?php

use Bga\Games\TicketToRideEurope\Objects\Map;

require_once(__DIR__.'/destinations.php');

class SwitzerlandMap extends Map {
    public function __construct(array $cities, array $routes, array $settings) {
        parent::__construct($cities, $routes, getAllDestinations(), settings: $settings);

        $this->rulesDifferences = [
            clienttranslate('All players start with 40 trains instead of 45 trains.'),
            clienttranslate('Locomotives count as a simple card, so you can take 2 visible locomotives in one turn'),
            clienttranslate('Locomotives can only be used for tunnels'),
            clienttranslate('Some tickets link to multiple destinations. If you complete at least one, you\'ll score the highest completed one. If you don\'t complete any, you will lose the lowest.'),
            clienttranslate('You can only play 3 players maximum. Double routes are only available at 3 players.'),
            clienttranslate('Game start: Deal 5 tickets and keep at least 2.'),
            clienttranslate('All unselected tickets will be discarded from the deck.'),
        ];
    }
    
    /**
     * List the destination tickets that will be used for the game.
     */
    function getDestinationToGenerate(int $expansionValue): array {
        $destinations = [];

        $base = getBaseDestinations();
        foreach($base as $typeArg => $destination) {
            $destinations[] = [ 'type' => 1, 'type_arg' => $typeArg, 'nbr' => $typeArg <= 4 ? 2 : 1];
        }

        return [
            'deck' => $destinations
        ];
    }
}

function getMap(array $cities, array $routes, array $settings): Map {
    return new SwitzerlandMap($cities, $routes, $settings);
}

?>
