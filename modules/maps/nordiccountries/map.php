<?php

use Bga\Games\TicketToRideEurope\Objects\Map;

require_once(__DIR__.'/destinations.php');

class NordicCountriesMap extends Map {
    public function __construct(array $cities, array $routes, array $settings) {
        parent::__construct($cities, $routes, getAllDestinations(), settings: $settings);

        $this->rulesDifferences = [
            clienttranslate('All players start with 40 trains instead of 45 trains.'),
            clienttranslate('Locomotives count as a simple card, so you can take 2 visible locomotives in one turn'),
            clienttranslate('Face-up cards are not replaced when 3 or more Locomotives are visible.'),
            clienttranslate('Locomotives can only be used for tunnels and ferries'),
            clienttranslate('You can only play 3 players maximum. Double routes are only available at 3 players.'),
            clienttranslate('Game start: Deal 5 tickets and keep at least 2.'),
            clienttranslate('All unselected tickets will be discarded from the deck.'),
            clienttranslate('You can spend any set of 3 cards to replace a locomotive on ferries.'),
            clienttranslate('You can spend any set of 4 cards to replace a color card on the Murmansk-Lieksa route.'),
            clienttranslate('There is no longest path bonus, but a 10 points Globetrotter bonus for the most completed tickets'),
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
    return new NordicCountriesMap($cities, $routes, $settings);
}

?>
