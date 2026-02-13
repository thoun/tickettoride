<?php

use Bga\Games\TicketToRideEurope\Objects\BigCity;
use Bga\Games\TicketToRideEurope\Objects\Map;

require_once(__DIR__.'/destinations.php');

class UsaMap extends Map {
    public function __construct(array $cities, array $routes, array $settings) {
        parent::__construct($cities, $routes, getAllDestinations(), settings: $settings);
    }
    
    /**
     * Return if Globetrotter bonus card is used for the game.
     */
    function isGlobetrotterBonusActive(int $expansionValue): bool {
        return $this->pointsForGlobetrotter !== null && in_array($expansionValue, [1, 2]);
    }
    
    /**
     * Return if Longest Path bonus card is used for the game.
     */
    function isLongestPathBonusActive(int $expansionValue): bool {
        return $this->pointsForLongestPath !== null && in_array($expansionValue, [0, 2]);
    }
    
    /**
     * Return the number of destinations cards shown at the beginning, for each deck.
     */
    function getInitialDestinationPick(int $expansionValue): array {
        switch ($expansionValue) {
            case 2:
                return ['deck' => 5];
            case 3:
                return ['deck' => 4];
            default:
                return ['deck' => 3];
        }
    }
    
    /**
     * Return the minimum number of destinations cards to keep at the beginning.
     */
    function getInitialDestinationMinimumKept(int $expansionValue): int {
        switch ($expansionValue) {
            case 2:
                return 3;
            default:
                return 2;
        }
    }
    
    /**
     * Return the number of destinations cards shown at pick destination action.
     */
    function getAdditionalDestinationCardNumber(int $expansionValue): int {
        switch ($expansionValue) {
            case 2:
                return 4;
            case 3:
                return 4;
            default:
                return 3;
        }
    }

    function getBigCities(int $expansionValue): array {
        return $expansionValue === 3
            ? array_map(fn(array $city) => new BigCity(...$city), $this->mapSpecificSettings['bigCityHighlights'])
            : [];
    }

    function getPreloadImages(int $expansionValue): array {
        return $expansionValue > 0 ? ['destinations-1-1.jpg', 'destinations-1-2.jpg'] : ['destinations-1-0.jpg'];
    }
    
    /**
     * List the destination tickets that will be used for the game.
     */
    function getDestinationToGenerate(int $expansionValue): array {
        $destinations = [];

        switch ($expansionValue) {
            case 1:
                $expansion1910 = get1910Destinations();
                foreach($expansion1910 as $typeArg => $destination) {
                    $destinations[] = [ 'type' => 1, 'type_arg' => $typeArg, 'nbr' => 1];
                }
                break;
            case 2:
            case 3:
                $allExpansionDestinations = get1910Destinations() + getMegaDestinations();
                foreach($allExpansionDestinations as $typeArg => $destination) {
                    if ($expansionValue != 3 || in_array($destination->from, $this->bigCities) || in_array($destination->to, $this->bigCities)) {
                        $destinations[] = [ 'type' => 1, 'type_arg' => $typeArg, 'nbr' => 1];
                    }
                }
                break;
            default:
            $base = getBaseDestinations();
                foreach($base as $typeArg => $destination) {
                    $destinations[] = [ 'type' => 1, 'type_arg' => $typeArg, 'nbr' => 1];
                }
                break;
        }

        return [
            'deck' => $destinations
        ];
    }
}

function getMap(array $cities, array $routes, array $settings): Map {
    return new UsaMap($cities, $routes, $settings);
}

?>
