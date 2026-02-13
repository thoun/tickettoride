<?php

use Bga\Games\TicketToRideEurope\Game;
use Bga\Games\TicketToRideEurope\Objects\Map;

require_once(__DIR__.'/destinations.php');

class FranceMap extends Map {
    public function __construct(array $cities, array $routes, array $settings) {
        parent::__construct($cities, $routes, getAllDestinations(), settings: $settings);

        $this->rulesDifferences = [
            clienttranslate('Each player starts with 40 trains and 8 Train Car cards.'),
            clienttranslate('Deal 5 Destination Tickets at the start and keep at least 3. Shuffle all rejected initial tickets together and place them under the deck. Later, draw 4 tickets and keep at least 1; return unchosen tickets to the bottom of the deck.'),
            clienttranslate('After drawing Train Car cards, you must build one route: place an available Track Piece on a Track Bed of the same length. The Track Piece determines the route color. Any player may later claim the built route.'),
            clienttranslate('A Track Piece cannot cross another Track Piece or a claimed route. Building a crossing route permanently cuts off the crossed routes, even after the built route is claimed.'),
            clienttranslate('With 2 or 3 players, only one track of each double or triple route may be built or claimed. With 4 or 5 players, each track must be built separately. A player may build several parallel tracks on different turns, but cannot claim more than one.'),
            clienttranslate('Only built routes can be claimed. One-space routes and printed grey routes are already built. When a route is claimed, its Track Piece returns to the supply.'),
            clienttranslate('Routes leading to neighboring countries or Corsica are separate dead ends. Routes leading to the same zone do not connect to each other.'),
            clienttranslate('Ferries require a Locomotive card for each Locomotive symbol on the route, plus matching cards for the remaining spaces.'),
            clienttranslate('The Longest Continuous Path bonus is worth 10 points and the Globetrotter bonus for the most completed tickets is worth 15 points. All players tied for either bonus receive its points.'),
        ];
    }

    function getDestinationToGenerate(int $expansionValue): array {
        $destinations = [];
        foreach (getBaseDestinations() as $typeArg => $destination) {
            $destinations[] = ['type' => 1, 'type_arg' => $typeArg, 'nbr' => 1];
        }

        return ['deck' => $destinations];
    }

    function setup(Game $game): void {
        $remainingTrackPieces = [];
        foreach ([PINK, WHITE, BLUE, YELLOW, ORANGE, BLACK, RED, GREEN] as $color) {
            $remainingTrackPieces[$color] = $this->mapSpecificSettings['trackPiecesPerColor'];
        }
        $game->bga->globals->set('REMAINING_TRACK_PIECES', $remainingTrackPieces);
        $game->bga->globals->set('PLACED_TRACK_PIECES', []);
    }

    function getMapSpecificData(Game $game): array {
        return [
            'remainingTrackPieces' => $game->bga->globals->get('REMAINING_TRACK_PIECES', []),
            'placedTrackPieces' => $game->bga->globals->get('PLACED_TRACK_PIECES', []),
        ];
    }
}

function getMap(array $cities, array $routes, array $settings): Map {
    return new FranceMap($cities, $routes, $settings);
}
