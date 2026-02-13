<?php

namespace Bga\Games\TicketToRideEurope\Objects;

use Bga\Games\TicketToRideEurope\Game;
use InvalidArgumentException;

class Map {
    public const LOCOMOTIVE_TUNNEL = 0b01;
    public const LOCOMOTIVE_FERRY = 0b10;

    public string $code;
    public int $width;
    public int $height;
    public ?int $expansion = null;
    public ?array $bigCities = null;
    public array $countriesEndPoints = [];

    /**
     * Points scored for claimed routes.
     */
    public array $routePoints = [
        1 => 1,
        2 => 2,
        3 => 4,
        4 => 7,
        5 => 10,
        6 => 15,
        7 => 18,
        8 => 21,
    ];

    public int $numberOfLocomotiveCards = 14;
    public int $numberOfColoredCards = 12;
    public int $initialTrainCarCardsInHand = 4; // Number of train car cards in hand, for each player, at the beginning of the game.
    public bool $visibleLocomotivesCountsAsTwoCards = true; // Says if it is possible to take only one visible locomotive.
    public int $locomotiveUsageRestriction = 0; // Combination of LOCOMOTIVE_TUNNEL / LOCOMOTIVE_FERRY for joker usage. (0 means no restriction)
    public ?int $resetVisibleCardsWithLocomotives = 3; // Resets visible cards when 3 locomotives are visible (null means disabled)
    
    public int $trainCarsPerPlayer = 45; // trains car tokens per player at the beginning of the game
    public int $additionalDestinationMinimumKept = 1; // Minimum number of destinations cards to keep at pick destination action.
    public bool $unusedInitialDestinationsGoToDeckBottom = true; // Indicates if unpicked destinations cards go back to the bottom of the deck.
    public bool $unusedAdditionalDestinationsGoToDeckBottom = true; // Indicates if unpicked destinations cards go back to the bottom of the deck.
    public ?int $pointsForLongestPath = null; // points for maximum longest continuous path (null means disabled)
    public ?int $pointsForGlobetrotter = null; // points for maximum completed destinations (null means disabled)
    public ?int $pointsForMostConnectedCities = null; // points for most connected cities (null means disabled)
    public array $maximumPlayerForDoubleRoutes = [2 => 1, 3 => 1, 4 => 2, 5 => 2]; // player count => maximum claimed tracks
    public array $maximumPlayerForTripleRoutes = [2 => 1, 3 => 1, 4 => 3, 5 => 3]; // player count => maximum claimed tracks
    public bool $differentLengthRoutesAreDoubleRoutes = true; // Whether parallel routes of different lengths count as a double route.
    public ?string $multilingualPdfRulesUrl = null; // PDF rules URL to display when it's not the base game
    // Keep rule summaries in PHP so BGA can find their clienttranslate() literals.
    public ?array $rulesDifferences = null;
    public ?int $stations = null;
    public ?int $cityMarkers = null;
    public ?array $mandalaPoints = null;
    public ?array $bulletTrainBonusPoints = null;
    public ?array $regionBonusPoints = null;
    public array $completeRegionsCountingDouble = [];
    public bool $ferryCards = false;
    public bool $useTechnologyCards = false;
    public array $technologyCardCosts = [];
    public bool $useBonusCards = false;
    public bool $useTrackBedPieces = false;
    /** Trackbed route id => ids of routes blocked when that track is built. */
    public array $blockedTrackBedRoutes = [];

    private array $initialDestinationPick = ['deck' => 3];
    private int $initialDestinationMinimumKept = 2;
    private int $additionalDestinationCardNumber = 3;
    private array $preloadImages = ['destinations-1-0.jpg'];
    protected array $mapSpecificSettings = [];

    /** Score selected bonus cards from each player's end-game hand, routes and tickets. */
    public function getBonusCardScores(Game $game, array $players): array {
        return [];
    }

    public function canClaimRouteWithTechnology(Route $route, array $technologyCards): bool {
        return true;
    }

    public function getLocomotiveSubstitutionSize(array $technologyCards): ?int {
        return null;
    }

    public function getAdditionalRoutePoints(Route $route, array $technologyCards): int {
        return 0;
    }

    public function getCompletedTicketBonus(int $completedTickets, array $technologyCards): int {
        return 0;
    }

    public function getMaximumHiddenTrainCardsPerAction(array $technologyCards): int {
        return 2;
    }

    public function getEndGameTechnologyBonuses(array $technologyCards, int $completedTickets, int $mostCompletedTickets, int $longestPath, int $longestPathInGame): array {
        return [];
    }

    /**
     * List for each type of share stock cards, the points awarded by ranking (index 0 means ranked first)
     */
    public ?array $shareStockPoints = null;
    /** Company names indexed by stock share type. */
    public ?array $shareStockCompanyNames = null;

    /**
     * @param City[] $cities
     * @param Route[] $routes
     * @param DestinationCard[][] $destinations
     * @param array $settings Map settings loaded from map.json
     */
    public function __construct(
        public array $cities,
        public array $routes,
        public array $destinations,
        array $routePoints = [],
        array $settings = [],
    ) {
        $this->routePoints = array_replace($this->routePoints, $routePoints, $settings['routePoints'] ?? []);
        unset($settings['routePoints']);
        foreach ($settings as $property => $value) {
            if (!property_exists(self::class, $property) || in_array($property, ['code', 'cities', 'routes', 'destinations'], true)) {
                throw new InvalidArgumentException("Invalid map setting: $property");
            }
            $this->$property = $value;
        }
    }

    public function setCode(string $code): void {
        $this->code = $code;
    }

    public function areRoutesDouble(object $route, object $otherRoute): bool {
        return $route->id !== $otherRoute->id
            && $route->from === $otherRoute->from
            && $route->to === $otherRoute->to
            && ($this->differentLengthRoutesAreDoubleRoutes || $route->number === $otherRoute->number);
    }

    /**
     * Return if Globetrotter bonus card is used for the game.
     */
    function isGlobetrotterBonusActive(int $expansionValue): bool {
        return $this->pointsForGlobetrotter !== null;
    }

    /**
     * Return if Longest Path bonus card is used for the game.
     */
    function isLongestPathBonusActive(int $expansionValue): bool {
        return $this->pointsForLongestPath !== null;
    }

    /**
     * Return the number of destinations cards shown at the beginning, for each deck.
     */
    function getInitialDestinationPick(int $expansionValue): array {
        return $this->initialDestinationPick;
    }

    /**
     * Return each player's Bullet Train bonus, based on their position on the
     * progression track. Tied players share a rank and still occupy all their
     * positions (for example: 1st, tied 2nd, tied 2nd, 4th).
     *
     * @param array<int, int> $positions position by player id
     * @return array<int, int> bonus points by player id
     */
    function getBulletTrainBonuses(array $positions): array {
        return [];
    }

    /**
     * Return the Regions Bonus for all distinct networks belonging to a player.
     */
    function getRegionsBonus(Game $game, int $playerId): int {
        return $this->getRegionsBonusForNetworks($game->mapManager->getConnectedNetworks($playerId));
    }

    /**
     * Return the total number of Regions counted across a player's distinct networks.
     */
    function getRegionsCount(Game $game, int $playerId): int {
        return array_sum($this->getRegionsCountsForNetworks($game->mapManager->getConnectedNetworks($playerId)));
    }

    /**
     * @param \Bga\Games\TicketToRideEurope\ConnectedNetwork[] $networks
     */
    function getRegionsBonusForNetworks(array $networks): int {
        if ($this->regionBonusPoints === null) {
            return 0;
        }

        $bonus = 0;
        $maximumScoredRegions = max(array_keys($this->regionBonusPoints));
        foreach ($this->getRegionsCountsForNetworks($networks) as $regionCount) {
            $bonus += $this->regionBonusPoints[min($regionCount, $maximumScoredRegions)] ?? 0;
        }

        return $bonus;
    }

    /**
     * @param \Bga\Games\TicketToRideEurope\ConnectedNetwork[] $networks
     * @return int[] region count by distinct network
     */
    private function getRegionsCountsForNetworks(array $networks): array {
        $citiesByRegion = [];
        foreach ($this->cities as $cityId => $city) {
            if ($city->region !== null) {
                $citiesByRegion[$city->region][] = $cityId;
            }
        }

        $regionCounts = [];
        foreach ($networks as $network) {
            $networkCities = array_fill_keys($network->cities, true);
            $connectedRegions = [];
            foreach ($network->cities as $cityId) {
                $region = $this->cities[$cityId]->region ?? null;
                if ($region !== null) {
                    $connectedRegions[$region] = true;
                }
            }

            $regionCount = count($connectedRegions);
            foreach ($this->completeRegionsCountingDouble as $region) {
                if (isset($connectedRegions[$region])
                    && count(array_filter($citiesByRegion[$region], fn($cityId) => !isset($networkCities[$cityId]))) === 0) {
                    $regionCount++;
                }
            }

            $regionCounts[] = $regionCount;
        }

        return $regionCounts;
    }

    /**
     * Return the minimum number of destinations cards to keep at the beginning.
     */
    function getInitialDestinationMinimumKept(int $expansionValue): int {
        return $this->initialDestinationMinimumKept;
    }

    /**
     * Return the number of destinations cards shown at pick destination action.
     */
    function getAdditionalDestinationCardNumber(int $expansionValue): int {
        return $this->additionalDestinationCardNumber;
    }

    function getBigCities(int $expansionValue): array {
        return [];
    }

    function getPreloadImages(int $expansionValue): array {
        return $this->preloadImages;
    }

    /**
     * List the destination tickets that will be used for the game.
     */
    function getDestinationToGenerate(int $expansionValue): array {
        $destinations = [];

        return [
            'deck' => $destinations
        ];
    }

    function setup(Game $game): void {}

    function getMapSpecificData(Game $game): array {
        return [];
    }

    function getPlayerMapSpecificData(Game $game, int $playerId): array {
        return [];
    }

    function getForbiddenCityMarkerCityIds(Game $game): array {
        return [];
    }

    function getStateAfterRouteClaim(Game $game, string $nextState): string {
        return $nextState;
    }

    /** Additional end-game point awards, included in the final-score projection. */
    function getEndGameBonuses(Game $game): array {
        return [];
    }
    
    function onClaimRoute(Game $game, int $playerId, Route $route): void {}

    function isLastTurn(Game $game): bool {
        return $game->getLowestTrainCarsCount() <= 2; // 2 means 0, 1, or 2 will start last turn
    }
}
