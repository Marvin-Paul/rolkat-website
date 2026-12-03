<?php
get_header();
?>
<main id="main-content">
    <header class="page-hero">
        <div class="container">
            <p class="eyebrow"><?php esc_html_e('Join our team', 'rolkat'); ?></p>
            <span class="section-title-accent" aria-hidden="true"></span>
            <h1><?php esc_html_e('Job Opportunities at ROLKAT', 'rolkat'); ?></h1>
            <p class="lead"><?php esc_html_e('Explore current opportunities and help us serve communities across Uganda.', 'rolkat'); ?></p>
        </div>
    </header>
    <section class="section">
        <div class="container">
            <div class="jobs-toolbar" data-jobs-filters>
                <label class="jobs-search"><i data-lucide="search" aria-hidden="true"></i><span class="screen-reader-text"><?php esc_html_e('Search jobs', 'rolkat'); ?></span>
                    <input type="search" data-job-search placeholder="<?php esc_attr_e('Search title, team, or location', 'rolkat'); ?>"></label>
                <label><span class="screen-reader-text"><?php esc_html_e('Filter by department', 'rolkat'); ?></span>
                    <select data-job-filter="department"><option value=""><?php esc_html_e('All departments', 'rolkat'); ?></option></select></label>
                <label><span class="screen-reader-text"><?php esc_html_e('Filter by location', 'rolkat'); ?></span>
                    <select data-job-filter="location"><option value=""><?php esc_html_e('All locations', 'rolkat'); ?></option></select></label>
                <label><span class="screen-reader-text"><?php esc_html_e('Filter by job type', 'rolkat'); ?></span>
                    <select data-job-filter="job_type"><option value=""><?php esc_html_e('All job types', 'rolkat'); ?></option>
                        <?php foreach (rolkat_job_types() as $type) : ?><option value="<?php echo esc_attr($type); ?>"><?php echo esc_html($type); ?></option><?php endforeach; ?>
                    </select></label>
            </div>
            <p class="jobs-result-count" data-job-count aria-live="polite"></p>
            <?php if (have_posts()) : ?>
                <div class="jobs-grid" data-job-results>
                    <?php while (have_posts()) : the_post(); ?>
                        <?php get_template_part('template-parts/content', 'job'); ?>
                    <?php endwhile; ?>
                </div>
                <?php the_posts_pagination(); ?>
            <?php else : ?>
                <p class="empty-state"><?php esc_html_e('There are no open positions right now. Please check back soon.', 'rolkat'); ?></p>
            <?php endif; ?>
            <p class="empty-state jobs-no-results" data-jobs-empty hidden><?php esc_html_e('No jobs match those filters.', 'rolkat'); ?></p>
        </div>
    </section>
</main>
<?php
get_footer();
