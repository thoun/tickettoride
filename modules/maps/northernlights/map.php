<?php

use Bga\Games\TicketToRideEurope\Game;
use Bga\Games\TicketToRideEurope\Objects\Map;
use Bga\GameFramework\NotificationMessage;

require_once(__DIR__.'/destinations.php');

class NorthernLightsMap extends Map {
    public function __construct(array $cities, array $routes, array $settings) {
        parent::__construct($cities, $routes, getAllDestinations(), settings: $settings);

        $this->rulesDifferences = [
            clienttranslate('All players start with 40 trains instead of 45 trains.'),
            clienttranslate('The Train Car deck contains 18 Locomotives and 12 cards of each color. Face-up cards are not replaced when 3 or more Locomotives are visible.'),
            clienttranslate('Double routes are only fully available in 4 and 5-player games. For triple routes, only 1 route can be claimed at 2 players, 2 routes at 3 players, and all 3 routes at 4 or 5 players. A player cannot claim more than one route between the same cities.'),
            clienttranslate('After claiming a route with a +X drawing bonus, draw X Train Car cards from the top of the deck.'),
            clienttranslate('At the start, randomly select 4 of the 11 bonus cards. Only these cards score at the end of the game. All players tied for a bonus receive its points.'),
            clienttranslate('To claim a ferry route, a player must play: a locomotive card OR a pair of train cards of the same color for each locomotive symbol on the route, in addition to a set of train cards of any one color for the remaining spaces.'),
        ];
    }

    /**
     * List the destination tickets that will be used for the game.
     */
    function getDestinationToGenerate(int $expansionValue): array {
        $destinations = [];
        foreach (getBaseDestinations() as $typeArg => $destination) {
            $destinations[] = ['type' => 1, 'type_arg' => $typeArg, 'nbr' => 1];
        }

        return ['deck' => $destinations];
    }

    function setup(Game $game): void {
        // Sprite indices 0-10 correspond to bonus cards A-K.
        $bonusCards = range(0, 10);
        shuffle($bonusCards);
        $game->bga->globals->set('SELECTED_BONUS_CARDS', array_slice($bonusCards, 0, 4));
    }

    function getMapSpecificData(Game $game): array {
        return ['bonusCards' => $game->bga->globals->get('SELECTED_BONUS_CARDS', [])];
    }

    public function getBonusCardScores(Game $game, array $players): array {
        $names = [
            clienttranslate('Call of the wild'), clienttranslate('Capital investment'),
            clienttranslate('Cost efficiency'), clienttranslate('Small steps strategist'),
            clienttranslate('Nordic Express'), clienttranslate('Local network'),
            clienttranslate('International tycoon'), clienttranslate('Polar Express'),
            clienttranslate('Snowplow award'), clienttranslate('Ferry Master'),
            clienttranslate('The wild west'),
        ];
        $points = $this->mapSpecificSettings['bonusCardPoints'];
        $capitalCities = $this->mapSpecificSettings['capitalCities'];
        $arcticCities = $this->mapSpecificSettings['arcticCities'];
        $norwayCountryId = $this->mapSpecificSettings['norwayCountryId'];
        $messages = [
            clienttranslate('${player_name} gains ${delta} points with ${bonus_name} bonus card by holding ${number} locomotive equivalents'),
            clienttranslate('${player_name} gains ${delta} points with ${bonus_name} bonus card by completing ${number} destinations involving a capital'),
            clienttranslate('${player_name} gains ${delta} points with ${bonus_name} bonus card with ${number} train cars remaining'),
            clienttranslate('${player_name} gains ${delta} points with ${bonus_name} bonus card by claiming ${number} single-space routes'),
            clienttranslate('${player_name} gains ${delta} points with ${bonus_name} bonus card with a continuous path of ${number} train cars'),
            clienttranslate('${player_name} gains ${delta} points with ${bonus_name} bonus card by completing ${number} destinations worth 5 points or fewer'),
            clienttranslate('${player_name} gains ${delta} points with ${bonus_name} bonus card by reaching ${number} countries'),
            clienttranslate('${player_name} gains ${delta} points with ${bonus_name} bonus card by completing ${number} destinations involving an Arctic city'),
            clienttranslate('${player_name} gains ${delta} points with ${bonus_name} bonus card by claiming ${number} routes connected to an Arctic city'),
            clienttranslate('${player_name} gains ${delta} points with ${bonus_name} bonus card by claiming ${number} ferry routes'),
            clienttranslate('${player_name} gains ${delta} points with ${bonus_name} bonus card by claiming ${number} routes involving Norway'),
        ];
        $values = [];
        foreach ($players as $playerId => $player) {
            $colors = array_count_values(array_map(fn($card) => $card->type, $player['hand']));
            $locomotives = $colors[0] ?? 0;
            unset($colors[0]);
            $locomotives += array_sum(array_map(fn($count) => intdiv($count, 2), $colors));

            $capitalTickets = $smallTickets = $arcticTickets = 0;
            foreach ($player['completedDestinations'] as $ticket) {
                $ends = array_merge([$ticket->from], (array)$ticket->to);
                $capitalTickets += (int)(bool)array_intersect($ends, $capitalCities);
                $arcticTickets += (int)(bool)array_intersect($ends, $arcticCities);
                $smallTickets += (int)($ticket->points <= 5);
            }

            $shortRoutes = $arcticRoutes = $ferries = $norwegianRoutes = 0;
            $countries = [];
            foreach ($player['routes'] as $route) {
                $ends = [$route->from, $route->to];
                $shortRoutes += (int)($route->number === 1);
                $arcticRoutes += (int)(bool)array_intersect($ends, $arcticCities);
                $ferries += (int)($route->locomotives > 0);
                $routeCountries = array_map(fn($cityId) => $this->cities[$cityId]->country, $ends);
                $norwegianRoutes += (int)in_array($norwayCountryId, $routeCountries, true);
                foreach ($routeCountries as $country) {
                    $countries[$country] = true;
                }
            }
            $values[$playerId] = [
                $locomotives, $capitalTickets, $player['remainingTrains'], $shortRoutes,
                $player['longestPathLength'], $smallTickets, count($countries),
                $arcticTickets, $arcticRoutes, $ferries, $norwegianRoutes,
            ];
        }

        $results = [];
        foreach ($game->bga->globals->get('SELECTED_BONUS_CARDS', []) as $type) {
            $best = max(array_column($values, $type));
            foreach ($values as $playerId => $metrics) {
                if ($metrics[$type] !== $best) {
                    continue;
                }
                $results[] = [
                    'playerId' => $playerId,
                    'points' => $points[$type],
                    'quantities' => array_map(fn($metrics) => $metrics[$type], $values),
                    'message' => new NotificationMessage($messages[$type], [
                        'bonusCardType' => $type,
                        'bonus_name' => $names[$type],
                        'number' => $best,
                        'i18n' => ['bonus_name'],
                    ]),
                ];
            }
        }
        return $results;
    }
}

function getMap(array $cities, array $routes, array $settings): Map {
    return new NorthernLightsMap($cities, $routes, $settings);
}
